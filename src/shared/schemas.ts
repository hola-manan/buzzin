/**
 * Shared domain model for Buzzin. Every agent's output is validated against these
 * Zod schemas (server side), and the web client uses the inferred types.
 */
import { z } from "zod";

// ───────────────────────────── Configuration ─────────────────────────────

export const Severity = z.enum(["blocking", "major", "minor"]);

export const ChecklistItem = z.object({
  id: z.string(),
  category: z.string(),
  title: z.string(),
  /** What "good" looks like — the agent judges the process against this. */
  criteria: z.string(),
  severity: Severity,
  enabled: z.boolean(),
});
export type ChecklistItem = z.infer<typeof ChecklistItem>;

/** Org-approved technology. Agents only get name + version and research the rest. */
export const CatalogEntry = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  enabled: z.boolean(),
});
export type CatalogEntry = z.infer<typeof CatalogEntry>;

export const Config = z.object({
  checklist: z.array(ChecklistItem),
  catalog: z.array(CatalogEntry),
});
export type Config = z.infer<typeof Config>;

// ───────────────────────── Stage 1: Process analysis ─────────────────────────

export const Actor = z.object({
  id: z.string().describe("Stable id, e.g. A1"),
  name: z.string(),
  type: z.enum(["human", "system", "external"]),
  responsibilities: z.string(),
});

export const ProcessStep = z.object({
  id: z.string().describe("Stable id, e.g. S1"),
  name: z.string(),
  actorId: z.string().describe("Id of the actor that performs the step"),
  description: z.string(),
  inputs: z.array(z.string()),
  outputs: z.array(z.string()),
  businessRules: z.array(z.string()),
  exceptions: z.array(z.string()).describe("What can go wrong and how it is handled"),
  sla: z.string().nullable(),
  automationCandidate: z.boolean(),
});

export const ChecklistAssessment = z.object({
  itemId: z.string(),
  status: z
    .enum(["covered", "resolved", "gap", "not_applicable"])
    .describe(
      "covered = the process already satisfies it; resolved = the agent closed the gap (see resolution); gap = still needs business input; not_applicable = does not apply (explain in evidence)",
    ),
  evidence: z.string(),
  gap: z.string().nullable(),
  resolution: z.string().nullable(),
  isAssumption: z
    .boolean()
    .describe("true when the resolution is the agent's assumption and still needs business confirmation"),
});

export const Question = z.object({
  id: z.string().describe("Stable id, e.g. Q1. Keep ids stable across revisions."),
  itemId: z.string().describe("Checklist item this question closes"),
  question: z.string(),
  why: z.string(),
  blocking: z.boolean(),
  suggestedAnswer: z.string().nullable(),
});

export const ProcessAnalysis = z.object({
  summary: z.string(),
  process: z.object({
    name: z.string(),
    owner: z.string().nullable(),
    trigger: z.string(),
    outcome: z.string(),
    actors: z.array(Actor),
    steps: z.array(ProcessStep),
  }),
  checklist: z.array(ChecklistAssessment),
  questions: z.array(Question),
  assumptions: z.array(z.string()),
  readiness: z.object({
    score: z.number().describe("0-100"),
    verdict: z.enum(["ready", "needs_input"]),
    rationale: z.string(),
  }),
});
export type ProcessAnalysis = z.infer<typeof ProcessAnalysis>;

// ───────────────────────── Stage 2a: Technology research ─────────────────────────

export const TechProfile = z.object({
  catalogId: z.string(),
  name: z.string(),
  version: z.string(),
  category: z.string().describe("e.g. relational database, event streaming, API gateway"),
  summary: z.string(),
  versionStatus: z.object({
    releaseDate: z.string().nullable(),
    support: z.enum(["supported", "end_of_life", "preview", "unknown"]),
    eolDate: z.string().nullable(),
    notes: z.string(),
  }),
  capabilities: z.array(z.string()).describe("Version-specific capabilities relevant to solution design"),
  interfaces: z.array(z.string()).describe("Protocols / APIs it exposes or consumes"),
  integratesWith: z.array(z.string()),
  constraints: z.array(z.string()).describe("Limits, known issues, licensing caveats"),
  securityFeatures: z.array(z.string()),
  operationalNotes: z.array(z.string()),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
});
export type TechProfile = z.infer<typeof TechProfile>;

export const StoredTechProfile = TechProfile.extend({ researchedAt: z.string() });
export type StoredTechProfile = z.infer<typeof StoredTechProfile>;

// ───────────────────────── Stage 2b: Technical design ─────────────────────────

export const ComponentKind = z.enum([
  "frontend",
  "gateway",
  "service",
  "worker",
  "workflow",
  "messaging",
  "database",
  "cache",
  "storage",
  "search",
  "identity",
  "observability",
  "integration",
  "ai",
  "external",
]);
export type ComponentKind = z.infer<typeof ComponentKind>;

export const Component = z.object({
  id: z.string().describe("Stable kebab-case id, e.g. onboarding-api"),
  name: z.string(),
  kind: ComponentKind,
  responsibility: z.string(),
  technology: z
    .object({ catalogId: z.string(), name: z.string(), version: z.string() })
    .nullable()
    .describe("Must reference an enabled catalog entry. null only for kind=external or when listed in techGaps"),
  processSteps: z.array(z.string()).describe("Process step ids this component implements"),
  scaling: z.string(),
});

export const DesignActor = z.object({
  id: z.string().describe("Reuse the process actor id for human actors"),
  name: z.string(),
  description: z.string(),
});

export const Integration = z.object({
  id: z.string().describe("Stable id, e.g. I1"),
  from: z.string().describe("component or actor id (the caller / producer)"),
  to: z.string().describe("component or actor id (the callee / consumer)"),
  protocol: z.string().describe("e.g. HTTPS/REST, gRPC, Kafka, JDBC, OIDC, SMTP"),
  style: z.enum(["sync", "async"]),
  purpose: z.string(),
  data: z.string(),
  security: z.string(),
});

export const DesignDecision = z.object({
  id: z.string(),
  title: z.string(),
  decision: z.string(),
  rationale: z.string(),
  alternatives: z.array(z.string()),
  catalogIds: z.array(z.string()),
  sources: z.array(z.string()).describe("URLs backing the decision"),
});

export const TechnicalDesign = z.object({
  overview: z.string(),
  architectureStyle: z.string(),
  actors: z.array(DesignActor),
  components: z.array(Component),
  integrations: z.array(Integration),
  dataModel: z.array(
    z.object({
      entity: z.string(),
      storeComponentId: z.string(),
      ownerComponentId: z.string(),
      classification: z.enum(["public", "internal", "confidential", "pii"]),
      retention: z.string(),
    }),
  ),
  nfrs: z.array(
    z.object({
      category: z.enum([
        "security",
        "availability",
        "scalability",
        "performance",
        "observability",
        "compliance",
        "disaster_recovery",
      ]),
      requirement: z.string(),
      approach: z.string(),
      componentIds: z.array(z.string()),
    }),
  ),
  deployment: z.object({ topology: z.string(), environments: z.array(z.string()), notes: z.array(z.string()) }),
  decisions: z.array(DesignDecision),
  traceability: z.array(
    z.object({
      stepId: z.string(),
      componentIds: z.array(z.string()),
      integrationIds: z.array(z.string()),
      notes: z.string(),
    }),
  ),
  risks: z.array(z.object({ risk: z.string(), impact: z.enum(["high", "medium", "low"]), mitigation: z.string() })),
  techGaps: z.array(
    z.object({
      need: z.string(),
      reason: z.string(),
      suggestion: z.string(),
      componentIds: z.array(z.string()),
    }),
  ),
});
export type TechnicalDesign = z.infer<typeof TechnicalDesign>;

export const DesignReview = z.object({
  verdict: z.enum(["approve", "revise"]),
  summary: z.string(),
  findings: z.array(
    z.object({
      severity: Severity,
      area: z.string(),
      finding: z.string(),
      recommendation: z.string(),
      refs: z.array(z.string()).describe("component / integration / step ids"),
    }),
  ),
});
export type DesignReview = z.infer<typeof DesignReview>;

// ───────────────────────── Stage 3: Architecture diagram ─────────────────────────

/** The diagram agent only decides presentation; nodes and edges come straight from the design. */
export const DiagramSpec = z.object({
  title: z.string(),
  zones: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      order: z.number().describe("Left-to-right tier position, 0 = leftmost"),
      memberIds: z.array(z.string()).describe("component / actor ids placed in this zone"),
    }),
  ),
  edgeLabels: z.array(
    z.object({ integrationId: z.string(), label: z.string().describe("<= 28 chars, e.g. 'REST · submit application'") }),
  ),
  notes: z.array(z.string()),
});
export type DiagramSpec = z.infer<typeof DiagramSpec>;

export const DiagramNode = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.union([ComponentKind, z.literal("actor")]),
  tech: z.string().nullable(),
  zoneId: z.string(),
});
export const DiagramEdge = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  label: z.string(),
  style: z.enum(["sync", "async"]),
});
export const DiagramGraph = z.object({
  title: z.string(),
  zones: z.array(z.object({ id: z.string(), label: z.string(), order: z.number() })),
  nodes: z.array(DiagramNode),
  edges: z.array(DiagramEdge),
  notes: z.array(z.string()),
});
export type DiagramGraph = z.infer<typeof DiagramGraph>;
export type DiagramNode = z.infer<typeof DiagramNode>;
export type DiagramEdge = z.infer<typeof DiagramEdge>;

// ───────────────────────────── Projects ─────────────────────────────

export const StageStatus = z.enum(["idle", "running", "awaiting_review", "approved", "error"]);
export type StageStatus = z.infer<typeof StageStatus>;

export const Check = z.object({ name: z.string(), passed: z.boolean(), detail: z.string() });
export type Check = z.infer<typeof Check>;

export const AgentEvent = z.object({
  ts: z.string(),
  agent: z.string(),
  type: z.enum(["start", "search", "fetch", "progress", "validation", "done", "error", "info"]),
  message: z.string(),
});
export type AgentEvent = z.infer<typeof AgentEvent>;

export const Project = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  processText: z.string(),
  answers: z.record(z.string(), z.string()),
  process: z.object({
    status: StageStatus,
    analysis: ProcessAnalysis.nullable(),
    revision: z.number(),
    feedback: z.string().nullable(),
    error: z.string().nullable(),
  }),
  design: z.object({
    status: StageStatus,
    design: TechnicalDesign.nullable(),
    review: DesignReview.nullable(),
    checks: z.array(Check),
    catalogIds: z.array(z.string()),
    revision: z.number(),
    feedback: z.string().nullable(),
    error: z.string().nullable(),
  }),
  diagram: z.object({
    status: StageStatus,
    graph: DiagramGraph.nullable(),
    checks: z.array(Check),
    revision: z.number(),
    feedback: z.string().nullable(),
    error: z.string().nullable(),
  }),
});
export type Project = z.infer<typeof Project>;
