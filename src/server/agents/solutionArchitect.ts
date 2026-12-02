import {
  TechnicalDesign,
  type CatalogEntry,
  type DesignReview,
  type ProcessAnalysis,
  type StoredTechProfile,
} from "../../shared/schemas.js";
import { designChecks } from "../../shared/validate.js";
import { runAgent, type Emit } from "../llm/runAgent.js";
import { mockDesign } from "../mock/fixtures.js";

const SYSTEM = `You are the Solution Architect agent in Buzzin. You turn an approved business process into a precise technical design, using only the technologies the organisation has approved.

Inputs: the approved process (actors, steps, rules, and checklist results including the agreed resolutions), the approved technology catalog, and a research profile for each catalog entry at its exact version.

Design rules:
1. Technology scope. Every component you build or operate uses a catalog technology, with catalogId, name and version copied exactly from the catalog. If no catalog technology can meet a need, do not invent one: set technology to null and record a techGap that names the component in componentIds.
2. External systems and third parties named in the process (an ERP, partner APIs, providers) are components with kind "external" and technology null.
3. Human users are actors. Reuse the process actor ids when the mapping is one-to-one. When several human roles use the same channel, you may merge them into one actor and list the roles in its description.
4. Integrations are directed from the caller or producer to the callee or consumer. Asynchronous messaging always goes through the broker component (producer → broker, then broker → consumer), never producer → consumer directly. Each protocol must be one that the technology actually supports according to its research profile. Every component and actor must take part in at least one integration.
5. Version accuracy. Use only features available in the specified versions (check the research profiles). Record end-of-life or preview versions as risks.
6. Traceability. Map every process step to the components and integrations that implement it.
7. Turn the checklist results (data sensitivity, compliance and audit, access control, SLAs, volumes, continuity) into concrete NFRs with approaches and components.
8. Record the 5–10 decisions that matter most, with rationale and rejected alternatives, and cite source URLs from the research profiles.
9. Keep the design as simple as the process allows. Every component needs a clear, distinct responsibility. Prefer a few well-bounded services over many tiny ones (typically 6–18 components). Keep platform concerns (container platform, monitoring) in deployment and NFRs unless a component interacts with them directly.

You may use web_search or web_fetch to check compatibility between specific versions when the profiles are not enough.
When done, call submit_technical_design with the complete design. If it is rejected, fix every listed issue and resubmit the complete design.`;

export async function runSolutionArchitect(input: {
  analysis: ProcessAnalysis;
  catalog: CatalogEntry[];
  profiles: StoredTechProfile[];
  previous: TechnicalDesign | null;
  review: DesignReview | null;
  feedback: string | null;
  emit: Emit;
}) {
  const catalog = input.catalog.filter((c) => c.enabled).map(({ enabled: _e, ...c }) => c);
  const parts = [
    `<approved_process>\n${JSON.stringify(input.analysis)}\n</approved_process>`,
    `<technology_catalog>\n${JSON.stringify(catalog, null, 2)}\n</technology_catalog>`,
    `<technology_research>\n${JSON.stringify(input.profiles.map(({ researchedAt: _r, ...p }) => p))}\n</technology_research>`,
  ];
  if (input.previous) parts.push(`<previous_design>\n${JSON.stringify(input.previous)}\n</previous_design>`);
  if (input.review?.findings.length) parts.push(`<design_review_findings>\n${JSON.stringify(input.review.findings, null, 2)}\n</design_review_findings>`);
  if (input.feedback) parts.push(`<architect_feedback>\n${input.feedback}\n</architect_feedback>`);
  parts.push(
    input.previous
      ? "Revise the previous design to address every review finding and the architect's feedback, keeping ids stable where possible. Submit the full revised design."
      : "Produce the technical design and submit it.",
  );

  return runAgent({
    agent: "Solution Architect",
    system: SYSTEM,
    user: parts.join("\n\n"),
    schema: TechnicalDesign,
    submitTool: {
      name: "submit_technical_design",
      description: "Submit the complete technical design. It is checked deterministically for catalog scope, references, orphans and traceability.",
    },
    validate: (d) => designChecks(d, input.analysis, input.catalog).errors,
    web: { search: 4, fetch: 3 },
    effort: "high",
    emit: input.emit,
    maxSubmitAttempts: 5,
    mock: () => mockDesign(),
  });
}
