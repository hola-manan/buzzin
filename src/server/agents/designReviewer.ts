import {
  DesignReview,
  type ProcessAnalysis,
  type StoredTechProfile,
  type TechnicalDesign,
} from "../../shared/schemas.js";
import { runAgent, type Emit } from "../llm/runAgent.js";
import { mockReview } from "../mock/fixtures.js";

const SYSTEM = `You are the Design Reviewer agent in Buzzin, acting as a principal architect who independently reviews a technical design before a human architect signs it off.

Mechanical consistency (ids, catalog scope, orphans, traceability) has already passed automated checks. Spend your attention on judgement:
- Coverage: does the design implement every step, business rule, exception path and agreed checklist resolution in the process?
- Technology fit: is each technology used correctly for its exact version, according to the research profiles? Look for unsupported protocols, unavailable features and end-of-life versions.
- Integrations: are directions, sync/async choices and protocols right? Async must go through the broker. Look for missing calls the process clearly needs.
- Security: authentication and authorisation on every entry point, protection of confidential and PII data in transit and at rest, secrets handling, least privilege.
- Data: one owning component per entity, no shared databases across services without justification, retention.
- Resilience and operations: single points of failure, retries and idempotency on async paths, observability.
- Simplicity: components that are unnecessary or overlap.

Use "blocking" for a defect that would make the system incorrect or insecure, "major" for a significant gap, and "minor" for an improvement. Don't nitpick wording. The verdict is "revise" if there is any blocking or major finding, otherwise "approve".
Refer to components, integrations and steps by their ids in refs. Call submit_design_review when done.`;

export async function runDesignReviewer(input: {
  analysis: ProcessAnalysis;
  design: TechnicalDesign;
  profiles: StoredTechProfile[];
  emit: Emit;
}) {
  return runAgent({
    agent: "Design Reviewer",
    system: SYSTEM,
    user: [
      `<approved_process>\n${JSON.stringify(input.analysis)}\n</approved_process>`,
      `<technology_research>\n${JSON.stringify(input.profiles.map(({ researchedAt: _r, sources: _s, ...p }) => p))}\n</technology_research>`,
      `<technical_design>\n${JSON.stringify(input.design)}\n</technical_design>`,
      "Review the design and submit your review.",
    ].join("\n\n"),
    schema: DesignReview,
    submitTool: { name: "submit_design_review", description: "Submit the design review." },
    validate: (r) => {
      const serious = r.findings.some((f) => f.severity !== "minor");
      if (serious && r.verdict === "approve") return ['verdict must be "revise" when there is a blocking or major finding.'];
      if (!serious && r.verdict === "revise") return ['verdict must be "approve" when all findings are minor.'];
      return [];
    },
    effort: "high",
    emit: input.emit,
    mock: () => mockReview(),
  });
}
