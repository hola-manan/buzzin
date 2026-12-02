import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG } from "../server/defaults.js";
import { mockAnalysis, mockDesign, mockDiagramSpec } from "../server/mock/fixtures.js";
import { buildGraph, defaultSpec, designChecks, graphChecks, validateAnalysis, validateDiagramSpec } from "./validate.js";

const { checklist, catalog } = DEFAULT_CONFIG;

test("valid analysis passes; ready verdict with blocking questions is rejected", () => {
  assert.deepEqual(validateAnalysis(mockAnalysis(false), checklist), []);
  assert.deepEqual(validateAnalysis(mockAnalysis(true), checklist), []);
  const bad = mockAnalysis(false);
  bad.readiness.verdict = "ready";
  assert.ok(validateAnalysis(bad, checklist).some((e) => e.includes("blocking question")));
});

test("analysis must assess every enabled checklist item and reference real actors", () => {
  const a = mockAnalysis(false);
  a.checklist = a.checklist.filter((c) => c.itemId !== "sla");
  a.process.steps[0].actorId = "A99";
  const errs = validateAnalysis(a, checklist);
  assert.ok(errs.some((e) => e.includes('"sla"')));
  assert.ok(errs.some((e) => e.includes("A99")));
});

test("gap without a question is rejected", () => {
  const a = mockAnalysis(false);
  a.questions = a.questions.filter((q) => q.itemId !== "volumes");
  assert.ok(validateAnalysis(a, checklist).some((e) => e.includes("volumes")));
});

test("mock design passes all design checks", () => {
  const { errors, checks } = designChecks(mockDesign(), mockAnalysis(true), catalog);
  assert.deepEqual(errors, []);
  assert.ok(checks.every((c) => c.passed));
});

test("design outside the catalog, with wrong versions, dangling refs or orphans is rejected", () => {
  const d = mockDesign();
  d.components[0].technology = { catalogId: "angular", name: "Angular", version: "18" };
  d.components[1].technology = { catalogId: "react", name: "React", version: "18" };
  d.integrations[0].to = "nope";
  d.components.push({ id: "lonely", name: "Lonely", kind: "service", responsibility: "x", technology: { catalogId: "nodejs", name: "Node.js", version: "24 LTS" }, processSteps: [], scaling: "" });
  const { errors } = designChecks(d, mockAnalysis(true), catalog);
  assert.ok(errors.some((e) => e.includes("angular")));
  assert.ok(errors.some((e) => e.includes('exactly "React" version "19.2"')));
  assert.ok(errors.some((e) => e.includes('"nope"')));
  assert.ok(errors.some((e) => e.includes("lonely")));
});

test("disabled catalog entries are out of scope", () => {
  const cat = catalog.map((c) => (c.id === "kafka" ? { ...c, enabled: false } : c));
  assert.ok(designChecks(mockDesign(), mockAnalysis(true), cat).errors.some((e) => e.includes("kafka")));
});

test("untraced process step is rejected", () => {
  const d = mockDesign();
  d.traceability = d.traceability.filter((t) => t.stepId !== "S4");
  assert.ok(designChecks(d, mockAnalysis(true), catalog).errors.some((e) => e.includes("S4")));
});

test("null technology needs kind=external or a techGap", () => {
  const d = mockDesign();
  d.components[5].technology = null;
  assert.ok(designChecks(d, mockAnalysis(true), catalog).errors.some((e) => e.includes(d.components[5].id)));
  d.techGaps.push({ need: "x", reason: "y", suggestion: "z", componentIds: [d.components[5].id] });
  assert.deepEqual(designChecks(d, mockAnalysis(true), catalog).errors, []);
});

test("diagram: built graph mirrors the design 1:1 and passes every check", () => {
  const d = mockDesign();
  const spec = mockDiagramSpec();
  assert.deepEqual(validateDiagramSpec(spec, d), []);
  const g = buildGraph(spec, d);
  assert.equal(g.nodes.length, d.components.length + d.actors.length);
  assert.equal(g.edges.length, d.integrations.length);
  assert.ok(graphChecks(g, d).every((c) => c.passed));
  assert.deepEqual(g.zones.map((z) => z.order), g.zones.map((_, i) => i));
});

test("diagram spec: missing/duplicate placement and long labels are rejected", () => {
  const d = mockDesign();
  const spec = mockDiagramSpec();
  spec.zones[3].memberIds = spec.zones[3].memberIds.filter((m) => m !== "workflow");
  spec.zones[0].memberIds.push("idp");
  spec.edgeLabels[0].label = "x".repeat(40);
  const errs = validateDiagramSpec(spec, d);
  assert.ok(errs.some((e) => e.includes('"workflow" is not placed')));
  assert.ok(errs.some((e) => e.includes('"idp" is placed in more than one zone')));
  assert.ok(errs.some((e) => e.includes("max 28")));
});

test("fallback spec is always valid", () => {
  const d = mockDesign();
  assert.deepEqual(validateDiagramSpec(defaultSpec(d), d), []);
  assert.ok(graphChecks(buildGraph(defaultSpec(d), d), d).every((c) => c.passed));
});
