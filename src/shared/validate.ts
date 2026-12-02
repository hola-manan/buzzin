/**
 * Deterministic guard-rails. Agents must pass these before their output is accepted:
 * the agent loop feeds the errors back to the model so it corrects itself.
 * These are what make the final diagram "correct by construction".
 */
import type {
  CatalogEntry,
  ChecklistItem,
  Check,
  DiagramGraph,
  DiagramSpec,
  ProcessAnalysis,
  TechnicalDesign,
} from "./schemas.js";

const dupes = (ids: string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

// ───────────────────────── Stage 1 ─────────────────────────

export function validateAnalysis(a: ProcessAnalysis, checklist: ChecklistItem[]): string[] {
  const errors: string[] = [];
  const enabled = checklist.filter((c) => c.enabled);
  const assessed = a.checklist.map((c) => c.itemId);
  for (const item of enabled) {
    if (!assessed.includes(item.id)) errors.push(`Checklist item "${item.id}" (${item.title}) has no assessment.`);
  }
  for (const id of dupes(assessed)) errors.push(`Checklist item "${id}" is assessed more than once.`);
  const known = new Set(enabled.map((c) => c.id));
  for (const id of assessed) if (!known.has(id)) errors.push(`Assessment references unknown checklist item "${id}".`);

  const actorIds = new Set(a.process.actors.map((x) => x.id));
  for (const id of dupes(a.process.actors.map((x) => x.id))) errors.push(`Duplicate actor id "${id}".`);
  for (const id of dupes(a.process.steps.map((s) => s.id))) errors.push(`Duplicate step id "${id}".`);
  for (const s of a.process.steps) {
    if (!actorIds.has(s.actorId)) errors.push(`Step ${s.id} references unknown actor "${s.actorId}".`);
  }
  if (a.process.steps.length === 0) errors.push("The process has no steps.");

  for (const id of dupes(a.questions.map((q) => q.id))) errors.push(`Duplicate question id "${id}".`);
  for (const q of a.questions) {
    if (!known.has(q.itemId)) errors.push(`Question ${q.id} references unknown checklist item "${q.itemId}".`);
  }
  for (const c of a.checklist) {
    if (c.status === "gap" && !a.questions.some((q) => q.itemId === c.itemId)) {
      errors.push(`Checklist item "${c.itemId}" is a gap but no question asks the business to close it.`);
    }
    if (c.status === "resolved" && !c.resolution) errors.push(`Checklist item "${c.itemId}" is resolved but has no resolution.`);
  }
  const blockingOpen = a.questions.filter((q) => q.blocking).length;
  if (a.readiness.verdict === "ready" && blockingOpen > 0) {
    errors.push(`readiness.verdict is "ready" but ${blockingOpen} blocking question(s) are still open.`);
  }
  return errors;
}

// ───────────────────────── Stage 2 ─────────────────────────

export function designChecks(
  d: TechnicalDesign,
  analysis: ProcessAnalysis,
  catalog: CatalogEntry[],
): { errors: string[]; checks: Check[] } {
  const errors: string[] = [];
  const checks: Check[] = [];
  const allowed = new Map(catalog.filter((c) => c.enabled).map((c) => [c.id, c]));
  const compIds = d.components.map((c) => c.id);
  const actorIds = d.actors.map((a) => a.id);
  const nodeIds = new Set([...compIds, ...actorIds]);
  const intIds = new Set(d.integrations.map((i) => i.id));
  const gapComponents = new Set(d.techGaps.flatMap((g) => g.componentIds));

  // ids
  const idErrors = [
    ...dupes(compIds).map((id) => `Duplicate component id "${id}".`),
    ...dupes(actorIds).map((id) => `Duplicate actor id "${id}".`),
    ...dupes(d.integrations.map((i) => i.id)).map((id) => `Duplicate integration id "${id}".`),
    ...compIds.filter((id) => actorIds.includes(id)).map((id) => `Id "${id}" is used by both an actor and a component.`),
  ];
  errors.push(...idErrors);
  checks.push({ name: "Unique identifiers", passed: idErrors.length === 0, detail: idErrors.join(" ") || "All ids unique." });

  // technology scope
  const techErrors: string[] = [];
  for (const c of d.components) {
    if (c.technology) {
      const entry = allowed.get(c.technology.catalogId);
      if (!entry) techErrors.push(`Component "${c.id}" uses "${c.technology.catalogId}" which is not an enabled catalog entry.`);
      else if (entry.name !== c.technology.name || entry.version !== c.technology.version) {
        techErrors.push(
          `Component "${c.id}" technology must be exactly "${entry.name}" version "${entry.version}" (catalog ${entry.id}).`,
        );
      }
    } else if (c.kind !== "external" && !gapComponents.has(c.id)) {
      techErrors.push(`Component "${c.id}" has no technology; pick a catalog entry or list it in techGaps.componentIds.`);
    }
  }
  for (const dec of d.decisions) {
    for (const id of dec.catalogIds) if (!allowed.has(id)) techErrors.push(`Decision ${dec.id} references unknown catalog id "${id}".`);
  }
  errors.push(...techErrors);
  checks.push({
    name: "Technologies within approved catalog",
    passed: techErrors.length === 0,
    detail: techErrors.join(" ") || `${d.components.filter((c) => c.technology).length} components mapped to catalog entries.`,
  });

  // integrations
  const intErrors: string[] = [];
  for (const i of d.integrations) {
    if (!nodeIds.has(i.from)) intErrors.push(`Integration ${i.id} "from" references unknown id "${i.from}".`);
    if (!nodeIds.has(i.to)) intErrors.push(`Integration ${i.id} "to" references unknown id "${i.to}".`);
    if (i.from === i.to) intErrors.push(`Integration ${i.id} connects "${i.from}" to itself.`);
  }
  errors.push(...intErrors);
  checks.push({ name: "Integrations reference real components", passed: intErrors.length === 0, detail: intErrors.join(" ") || `${d.integrations.length} integrations resolved.` });

  const connected = new Set(d.integrations.flatMap((i) => [i.from, i.to]));
  const orphans = [...nodeIds].filter((id) => !connected.has(id));
  if (orphans.length) errors.push(`These components/actors have no integrations (every box must be connected): ${orphans.join(", ")}.`);
  checks.push({ name: "No orphan components", passed: orphans.length === 0, detail: orphans.length ? `Orphans: ${orphans.join(", ")}` : "Every component is connected." });

  // traceability
  const traceErrors: string[] = [];
  const steps = analysis.process.steps.map((s) => s.id);
  for (const s of steps) {
    const t = d.traceability.find((x) => x.stepId === s);
    if (!t || t.componentIds.length === 0) traceErrors.push(`Process step ${s} is not traced to any component.`);
  }
  for (const t of d.traceability) {
    if (!steps.includes(t.stepId)) traceErrors.push(`Traceability references unknown step "${t.stepId}".`);
    for (const c of t.componentIds) if (!nodeIds.has(c)) traceErrors.push(`Traceability for ${t.stepId} references unknown component "${c}".`);
    for (const i of t.integrationIds) if (!intIds.has(i)) traceErrors.push(`Traceability for ${t.stepId} references unknown integration "${i}".`);
  }
  for (const c of d.components) {
    for (const s of c.processSteps) if (!steps.includes(s)) traceErrors.push(`Component "${c.id}" references unknown step "${s}".`);
  }
  errors.push(...traceErrors);
  checks.push({
    name: "Every process step traced to the design",
    passed: traceErrors.length === 0,
    detail: traceErrors.join(" ") || `${steps.length}/${steps.length} steps traced.`,
  });

  // data model
  const dataErrors: string[] = [];
  for (const e of d.dataModel) {
    const store = d.components.find((c) => c.id === e.storeComponentId);
    if (!store) dataErrors.push(`Entity "${e.entity}" is stored in unknown component "${e.storeComponentId}".`);
    else if (!["database", "cache", "storage", "search", "messaging"].includes(store.kind) && store.kind !== "external") {
      dataErrors.push(`Entity "${e.entity}" is stored in "${store.id}" which is a ${store.kind}, not a data store.`);
    }
    if (!nodeIds.has(e.ownerComponentId)) dataErrors.push(`Entity "${e.entity}" owner "${e.ownerComponentId}" is unknown.`);
  }
  for (const n of d.nfrs) for (const c of n.componentIds) if (!nodeIds.has(c)) dataErrors.push(`NFR "${n.requirement}" references unknown component "${c}".`);
  errors.push(...dataErrors);
  checks.push({ name: "Data model & NFRs reference real components", passed: dataErrors.length === 0, detail: dataErrors.join(" ") || "All references resolved." });

  return { errors, checks };
}

// ───────────────────────── Stage 3 ─────────────────────────

export const EDGE_LABEL_MAX = 28;

export function validateDiagramSpec(spec: DiagramSpec, d: TechnicalDesign): string[] {
  const errors: string[] = [];
  const nodeIds = [...d.actors.map((a) => a.id), ...d.components.map((c) => c.id)];
  const placed = spec.zones.flatMap((z) => z.memberIds);
  for (const id of nodeIds) if (!placed.includes(id)) errors.push(`"${id}" is not placed in any zone.`);
  for (const id of dupes(placed)) errors.push(`"${id}" is placed in more than one zone.`);
  for (const id of placed) if (!nodeIds.includes(id)) errors.push(`Zone member "${id}" is not a component or actor in the design.`);
  for (const id of dupes(spec.zones.map((z) => z.id))) errors.push(`Duplicate zone id "${id}".`);
  for (const z of spec.zones) if (z.memberIds.length === 0) errors.push(`Zone "${z.id}" is empty; remove it.`);
  if (spec.zones.length > 8) errors.push(`Too many zones (${spec.zones.length}); use at most 8 for readability.`);
  const intIds = d.integrations.map((i) => i.id);
  for (const l of spec.edgeLabels) {
    if (!intIds.includes(l.integrationId)) errors.push(`Edge label references unknown integration "${l.integrationId}".`);
    if (l.label.length > EDGE_LABEL_MAX) errors.push(`Edge label for ${l.integrationId} is ${l.label.length} chars; max ${EDGE_LABEL_MAX}.`);
  }
  for (const id of intIds) if (!spec.edgeLabels.some((l) => l.integrationId === id)) errors.push(`Integration ${id} has no edge label.`);
  return errors;
}

/** Deterministic projection: every component/actor → exactly one node, every integration → exactly one edge. */
export function buildGraph(spec: DiagramSpec, d: TechnicalDesign): DiagramGraph {
  const zoneOf = new Map<string, string>();
  for (const z of spec.zones) for (const m of z.memberIds) zoneOf.set(m, z.id);
  const label = new Map(spec.edgeLabels.map((l) => [l.integrationId, l.label]));
  return {
    title: spec.title,
    zones: [...spec.zones]
      .sort((a, b) => a.order - b.order)
      .map((z, i) => ({ id: z.id, label: z.label, order: i })),
    nodes: [
      ...d.actors.map((a) => ({ id: a.id, label: a.name, kind: "actor" as const, tech: null, zoneId: zoneOf.get(a.id)! })),
      ...d.components.map((c) => ({
        id: c.id,
        label: c.name,
        kind: c.kind,
        tech: c.technology ? `${c.technology.name} ${c.technology.version}` : c.kind === "external" ? "External" : "Tech gap",
        zoneId: zoneOf.get(c.id)!,
      })),
    ],
    edges: d.integrations.map((i) => ({
      id: i.id,
      from: i.from,
      to: i.to,
      label: label.get(i.id) ?? i.protocol,
      style: i.style,
    })),
    notes: spec.notes,
  };
}

export function graphChecks(g: DiagramGraph, d: TechnicalDesign): Check[] {
  const nodeIds = new Set(g.nodes.map((n) => n.id));
  const expectedNodes = [...d.actors.map((a) => a.id), ...d.components.map((c) => c.id)];
  const missingNodes = expectedNodes.filter((id) => !nodeIds.has(id));
  const edgeIds = new Set(g.edges.map((e) => e.id));
  const missingEdges = d.integrations.filter((i) => !edgeIds.has(i.id)).map((i) => i.id);
  const dangling = g.edges.filter((e) => !nodeIds.has(e.from) || !nodeIds.has(e.to)).map((e) => e.id);
  const zoneIds = new Set(g.zones.map((z) => z.id));
  const unzoned = g.nodes.filter((n) => !zoneIds.has(n.zoneId)).map((n) => n.id);
  const techMismatch = d.components
    .filter((c) => c.technology)
    .filter((c) => g.nodes.find((n) => n.id === c.id)?.tech !== `${c.technology!.name} ${c.technology!.version}`)
    .map((c) => c.id);
  return [
    { name: "Every component & actor drawn exactly once", passed: missingNodes.length === 0 && g.nodes.length === expectedNodes.length, detail: missingNodes.length ? `Missing: ${missingNodes.join(", ")}` : `${g.nodes.length} nodes.` },
    { name: "Every integration drawn", passed: missingEdges.length === 0 && g.edges.length === d.integrations.length, detail: missingEdges.length ? `Missing: ${missingEdges.join(", ")}` : `${g.edges.length} edges.` },
    { name: "No dangling connectors", passed: dangling.length === 0, detail: dangling.length ? `Dangling: ${dangling.join(", ")}` : "All edges attach to nodes." },
    { name: "Every node sits in a zone", passed: unzoned.length === 0, detail: unzoned.length ? `Unzoned: ${unzoned.join(", ")}` : `${g.zones.length} zones.` },
    { name: "Technology labels match the design", passed: techMismatch.length === 0, detail: techMismatch.length ? `Mismatch: ${techMismatch.join(", ")}` : "All labels match catalog versions." },
  ];
}

/** Fallback layout spec used if the diagram agent cannot produce a valid one. */
export function defaultSpec(d: TechnicalDesign): DiagramSpec {
  const tiers: { id: string; label: string; kinds: string[] }[] = [
    { id: "users", label: "Users & Channels", kinds: ["actor", "frontend"] },
    { id: "edge", label: "Edge & Identity", kinds: ["gateway", "identity"] },
    { id: "app", label: "Application Services", kinds: ["service", "workflow", "worker", "ai", "integration"] },
    { id: "messaging", label: "Messaging", kinds: ["messaging"] },
    { id: "data", label: "Data", kinds: ["database", "cache", "storage", "search"] },
    { id: "platform", label: "Platform & Observability", kinds: ["observability"] },
    { id: "external", label: "External Systems", kinds: ["external"] },
  ];
  const items = [...d.actors.map((a) => ({ id: a.id, kind: "actor" })), ...d.components.map((c) => ({ id: c.id, kind: c.kind as string }))];
  const zones = tiers
    .map((t, order) => ({ id: t.id, label: t.label, order, memberIds: items.filter((i) => t.kinds.includes(i.kind)).map((i) => i.id) }))
    .filter((z) => z.memberIds.length);
  return {
    title: "Solution architecture",
    zones,
    edgeLabels: d.integrations.map((i) => ({ integrationId: i.id, label: i.protocol.slice(0, EDGE_LABEL_MAX) })),
    notes: [],
  };
}
