/**
 * Orchestrator: deterministic pipeline that sequences the agents, enforces the
 * human approval gates between stages, and persists every result.
 *
 *   Stage 1  Process Analyst ⇄ business user (questions/answers) → approve
 *   Stage 2  Tech Researchers (fan-out, cached) → Solution Architect → Design Reviewer
 *            → (one automatic revision if the reviewer asks) → architect approves
 *   Stage 3  Diagram Architect → deterministic graph build + checks → approve
 */
import { runDesignReviewer } from "./agents/designReviewer.js";
import { runDiagramArchitect } from "./agents/diagramArchitect.js";
import { runProcessAnalyst } from "./agents/processAnalyst.js";
import { runSolutionArchitect } from "./agents/solutionArchitect.js";
import { runTechResearcher } from "./agents/techResearcher.js";
import { AgentError, type Emit } from "./llm/runAgent.js";
import { emitEvent, getConfig, getProfile, getProject, HttpError, saveProfile, updateProject } from "./store.js";
import type { CatalogEntry, Project, StoredTechProfile } from "../shared/schemas.js";
import { buildGraph, defaultSpec, designChecks, graphChecks, validateDiagramSpec } from "../shared/validate.js";

const running = new Set<string>();
const RESEARCH_CONCURRENCY = Number(process.env.BUZZIN_RESEARCH_CONCURRENCY ?? 4);

const emitter = (projectId: string, agent: string): Emit => (type, message) => emitEvent(projectId, agent, type, message);

function launch(projectId: string, stage: "process" | "design" | "diagram", job: () => Promise<void>) {
  if (running.has(projectId)) throw new HttpError(409, "An agent run is already in progress for this project.");
  running.add(projectId);
  void (async () => {
    try {
      await job();
    } catch (err) {
      const msg =
        err instanceof AgentError && err.lastErrors.length
          ? `${err.message} Last issues: ${err.lastErrors.slice(0, 5).join(" ")}`
          : (err as Error).message;
      emitEvent(projectId, "Orchestrator", "error", msg);
      await updateProject(projectId, (p) => {
        p[stage].status = "error";
        p[stage].error = msg;
      }).catch(() => {});
    } finally {
      running.delete(projectId);
    }
  })();
}

const resetDesign = (p: Project) => {
  p.design = { status: "idle", design: null, review: null, checks: [], catalogIds: [], revision: 0, feedback: null, error: null };
};
const resetDiagram = (p: Project) => {
  p.diagram = { status: "idle", graph: null, checks: [], revision: 0, feedback: null, error: null };
};

// ───────────────────────── Stage 1 ─────────────────────────

export async function runProcessStage(projectId: string, feedback: string | null) {
  const project = await getProject(projectId);
  const { checklist } = await getConfig();
  if (!checklist.some((c) => c.enabled)) throw new HttpError(400, "Enable at least one checklist item first.");
  launch(projectId, "process", async () => {
    await updateProject(projectId, (p) => {
      p.process.status = "running";
      p.process.error = null;
      p.process.feedback = feedback;
      resetDesign(p);
      resetDiagram(p);
    });
    emitEvent(projectId, "Orchestrator", "info", project.process.analysis ? "Revising process analysis" : "Analysing process against checklist");
    const analysis = await runProcessAnalyst({
      processText: project.processText,
      checklist,
      previous: project.process.analysis,
      answers: project.answers,
      feedback,
      emit: emitter(projectId, "Process Analyst"),
    });
    await updateProject(projectId, (p) => {
      p.process.analysis = analysis;
      p.process.revision += 1;
      p.process.status = "awaiting_review";
    });
  });
}

export async function approveProcess(projectId: string) {
  return updateProject(projectId, (p) => {
    const a = p.process.analysis;
    if (!a || p.process.status !== "awaiting_review") throw new HttpError(409, "Nothing to approve yet.");
    const blocking = a.questions.filter((q) => q.blocking);
    if (blocking.length) throw new HttpError(409, `Answer the ${blocking.length} blocking question(s) and re-run the analysis first.`);
    p.process.status = "approved";
    resetDesign(p);
    resetDiagram(p);
    emitEvent(projectId, "Orchestrator", "info", "Process approved by business user");
  });
}

// ───────────────────────── Stage 2 ─────────────────────────

async function researchCatalog(projectId: string, entries: CatalogEntry[], refresh: boolean): Promise<StoredTechProfile[]> {
  const out: StoredTechProfile[] = [];
  const queue = [...entries];
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      const cached = refresh ? null : await getProfile(e);
      if (cached) {
        emitEvent(projectId, "Tech Researcher", "info", `Using cached research for ${e.name} ${e.version}`);
        out.push(cached);
        continue;
      }
      const agent = `Tech Researcher: ${e.name} ${e.version}`;
      const profile = await runTechResearcher(e, emitter(projectId, agent));
      const stored = { ...profile, researchedAt: new Date().toISOString() };
      await saveProfile(e, stored);
      out.push(stored);
    }
  };
  await Promise.all(Array.from({ length: Math.min(RESEARCH_CONCURRENCY, entries.length) }, worker));
  return entries.map((e) => out.find((p) => p.catalogId === e.id)!);
}

export async function runDesignStage(projectId: string, opts: { feedback: string | null; refreshResearch: boolean }) {
  const project = await getProject(projectId);
  if (project.process.status !== "approved" || !project.process.analysis) {
    throw new HttpError(409, "The business process must be approved first.");
  }
  const analysis = project.process.analysis;
  const { catalog } = await getConfig();
  const enabled = catalog.filter((c) => c.enabled);
  if (!enabled.length) throw new HttpError(400, "Enable at least one catalog technology first.");

  launch(projectId, "design", async () => {
    await updateProject(projectId, (p) => {
      p.design.status = "running";
      p.design.error = null;
      p.design.feedback = opts.feedback;
      resetDiagram(p);
    });
    emitEvent(projectId, "Orchestrator", "info", `Researching ${enabled.length} approved technologies`);
    const profiles = await researchCatalog(projectId, enabled, opts.refreshResearch);

    const isRevision = !!project.design.design && !!opts.feedback;
    emitEvent(projectId, "Orchestrator", "info", isRevision ? "Revising technical design with architect feedback" : "Designing solution");
    let design = await runSolutionArchitect({
      analysis,
      catalog,
      profiles,
      previous: isRevision ? project.design.design : null,
      review: isRevision ? project.design.review : null,
      feedback: opts.feedback,
      emit: emitter(projectId, "Solution Architect"),
    });

    let review = await runDesignReviewer({ analysis, design, profiles, emit: emitter(projectId, "Design Reviewer") });
    if (review.verdict === "revise") {
      emitEvent(projectId, "Orchestrator", "info", `Reviewer requested changes (${review.findings.filter((f) => f.severity !== "minor").length} major/blocking); revising`);
      design = await runSolutionArchitect({
        analysis,
        catalog,
        profiles,
        previous: design,
        review,
        feedback: opts.feedback,
        emit: emitter(projectId, "Solution Architect"),
      });
      review = await runDesignReviewer({ analysis, design, profiles, emit: emitter(projectId, "Design Reviewer") });
    }

    const { checks } = designChecks(design, analysis, catalog);
    await updateProject(projectId, (p) => {
      p.design.design = design;
      p.design.review = review;
      p.design.checks = checks;
      p.design.catalogIds = enabled.map((e) => e.id);
      p.design.revision += 1;
      p.design.status = "awaiting_review";
    });
  });
}

export async function approveDesign(projectId: string) {
  await updateProject(projectId, (p) => {
    if (!p.design.design || p.design.status !== "awaiting_review") throw new HttpError(409, "Nothing to approve yet.");
    p.design.status = "approved";
    emitEvent(projectId, "Orchestrator", "info", "Technical design approved by architect");
  });
  await runDiagramStage(projectId, null);
}

// ───────────────────────── Stage 3 ─────────────────────────

export async function runDiagramStage(projectId: string, feedback: string | null) {
  const project = await getProject(projectId);
  const design = project.design.design;
  if (project.design.status !== "approved" || !design) throw new HttpError(409, "The technical design must be approved first.");

  launch(projectId, "diagram", async () => {
    await updateProject(projectId, (p) => {
      p.diagram.status = "running";
      p.diagram.error = null;
      p.diagram.feedback = feedback;
    });
    let spec;
    try {
      spec = await runDiagramArchitect({ design, feedback, emit: emitter(projectId, "Diagram Architect") });
    } catch (err) {
      if (!(err instanceof AgentError)) throw err;
      emitEvent(projectId, "Orchestrator", "info", `Diagram agent failed (${err.message}); using the default tiered layout`);
      spec = defaultSpec(design);
    }
    const specErrors = validateDiagramSpec(spec, design);
    if (specErrors.length) throw new Error(`Diagram spec invalid: ${specErrors.join(" ")}`);
    const graph = buildGraph(spec, design);
    const checks = graphChecks(graph, design);
    emitEvent(projectId, "Orchestrator", checks.every((c) => c.passed) ? "done" : "error", `Diagram built: ${checks.filter((c) => c.passed).length}/${checks.length} correctness checks passed`);
    await updateProject(projectId, (p) => {
      p.diagram.graph = graph;
      p.diagram.checks = checks;
      p.diagram.revision += 1;
      p.diagram.status = "awaiting_review";
    });
  });
}

export async function approveDiagram(projectId: string) {
  return updateProject(projectId, (p) => {
    if (!p.diagram.graph || p.diagram.status !== "awaiting_review") throw new HttpError(409, "Nothing to approve yet.");
    p.diagram.status = "approved";
    emitEvent(projectId, "Orchestrator", "info", "Architecture diagram approved");
  });
}

export const isRunning = (projectId: string) => running.has(projectId);
