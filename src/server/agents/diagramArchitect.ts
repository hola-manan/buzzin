import { DiagramSpec, type TechnicalDesign } from "../../shared/schemas.js";
import { EDGE_LABEL_MAX, validateDiagramSpec } from "../../shared/validate.js";
import { runAgent, type Emit } from "../llm/runAgent.js";
import { mockDiagramSpec } from "../mock/fixtures.js";

const SYSTEM = `You are the Diagram Architect agent in Buzzin. You design the presentation of a technical architecture diagram so that it is clean and easy to read at a glance.

The boxes and arrows are not yours to choose. Every actor and component in the design becomes exactly one box, and every integration becomes exactly one arrow. This is enforced in code, so the diagram always matches the design. You decide:
1. Zones: 3–7 labelled tiers, laid out left to right in "order" (0 = leftmost). Follow the request flow, e.g. Users → Channels → Edge & Identity → Application services → Messaging/Data → External systems. Use trust boundaries where they matter more (e.g. "Partner network", "Corporate network"). Put external systems in their own zone on the far right. Place every actor and component in exactly one zone. Zone labels are 24 characters or fewer.
2. Choose the order so that most arrows point left to right and few arrows run backwards or cross zones.
3. Edge labels: one per integration, at most ${EDGE_LABEL_MAX} characters, in the form "<protocol> · <purpose>", e.g. "HTTPS · submit request", "Kafka · docs.uploaded", "JDBC", "OIDC · login".
4. Title: a short diagram title. Notes: up to 4 short notes a reader needs (e.g. "All service-to-service traffic uses mTLS").

Call submit_diagram_spec when done. If it is rejected, fix every issue and resubmit.`;

export async function runDiagramArchitect(input: { design: TechnicalDesign; feedback: string | null; emit: Emit }) {
  const d = input.design;
  const brief = {
    actors: d.actors.map((a) => ({ id: a.id, name: a.name })),
    components: d.components.map((c) => ({ id: c.id, name: c.name, kind: c.kind, tech: c.technology?.name ?? null })),
    integrations: d.integrations.map((i) => ({ id: i.id, from: i.from, to: i.to, protocol: i.protocol, style: i.style, purpose: i.purpose })),
    architectureStyle: d.architectureStyle,
    deployment: d.deployment,
  };
  const parts = [`<design>\n${JSON.stringify(brief, null, 2)}\n</design>`];
  if (input.feedback) parts.push(`<architect_feedback>\n${input.feedback}\n</architect_feedback>`);
  parts.push("Design the diagram presentation and submit it.");

  return runAgent({
    agent: "Diagram Architect",
    system: SYSTEM,
    user: parts.join("\n\n"),
    schema: DiagramSpec,
    submitTool: {
      name: "submit_diagram_spec",
      description: "Submit zones, edge labels, title and notes. Checked for completeness against the design.",
    },
    validate: (s) => validateDiagramSpec(s, d),
    effort: "medium",
    emit: input.emit,
    mock: () => mockDiagramSpec(),
  });
}
