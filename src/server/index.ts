import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { z } from "zod";
import { CatalogEntry, ChecklistItem, type Project } from "../shared/schemas.js";
import { SAMPLE_PROCESS } from "./defaults.js";
import { MOCK, MODEL } from "./llm/runAgent.js";
import {
  approveDesign,
  approveDiagram,
  approveProcess,
  isRunning,
  runDesignStage,
  runDiagramStage,
  runProcessStage,
} from "./orchestrator.js";
import { renderReport } from "./report.js";
import {
  bus,
  createProject,
  deleteProject,
  getConfig,
  getEvents,
  getProject,
  HttpError,
  listProfiles,
  listProjects,
  saveConfig,
  updateProject,
} from "./store.js";

const app = express();
app.use(express.json({ limit: "2mb" }));

const body = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
};
const id = (req: Request) => String(req.params.id);

app.get("/api/meta", (_req, res) => res.json({ mock: MOCK, model: MODEL }));
app.get("/api/sample", (_req, res) => res.json(SAMPLE_PROCESS));

// ── configuration ──
app.get("/api/config", async (_req, res) => res.json(await getConfig()));
app.put("/api/config/checklist", async (req, res) => {
  const checklist = body(z.array(ChecklistItem), req);
  const ids = checklist.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "Checklist ids must be unique.");
  const cfg = await getConfig();
  await saveConfig({ ...cfg, checklist });
  res.json({ ...cfg, checklist });
});
app.put("/api/config/catalog", async (req, res) => {
  const catalog = body(z.array(CatalogEntry), req);
  const ids = catalog.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "Catalog ids must be unique.");
  const cfg = await getConfig();
  await saveConfig({ ...cfg, catalog });
  res.json({ ...cfg, catalog });
});
app.get("/api/profiles", async (_req, res) => res.json(await listProfiles()));

// ── projects ──
app.get("/api/projects", async (_req, res) => {
  const all = await listProjects();
  res.json(
    all.map((p) => ({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      stages: { process: p.process.status, design: p.design.status, diagram: p.diagram.status },
    })),
  );
});
app.post("/api/projects", async (req, res) => {
  const { name, processText } = body(z.object({ name: z.string().trim().min(1).max(120), processText: z.string().trim().min(20).max(50000) }), req);
  const now = new Date().toISOString();
  const p: Project = {
    id: randomUUID().slice(0, 8),
    name,
    processText,
    createdAt: now,
    updatedAt: now,
    answers: {},
    process: { status: "idle", analysis: null, revision: 0, feedback: null, error: null },
    design: { status: "idle", design: null, review: null, checks: [], catalogIds: [], revision: 0, feedback: null, error: null },
    diagram: { status: "idle", graph: null, checks: [], revision: 0, feedback: null, error: null },
  };
  await createProject(p);
  res.status(201).json(p);
});
app.get("/api/projects/:id", async (req, res) => res.json({ ...(await getProject(id(req))), running: isRunning(id(req)) }));
app.patch("/api/projects/:id", async (req, res) => {
  const patch = body(z.object({ name: z.string().trim().min(1).max(120).optional(), processText: z.string().trim().min(20).max(50000).optional() }), req);
  if (isRunning(id(req))) throw new HttpError(409, "Wait for the current run to finish.");
  res.json(await updateProject(id(req), (p) => void Object.assign(p, patch)));
});
app.delete("/api/projects/:id", async (req, res) => {
  if (isRunning(id(req))) throw new HttpError(409, "Wait for the current run to finish.");
  await deleteProject(id(req));
  res.status(204).end();
});
app.put("/api/projects/:id/answers", async (req, res) => {
  const { answers } = body(z.object({ answers: z.record(z.string(), z.string().max(4000)) }), req);
  res.json(await updateProject(id(req), (p) => void (p.answers = { ...p.answers, ...answers })));
});

const Feedback = z.object({ feedback: z.string().trim().max(8000).nullish(), refreshResearch: z.boolean().optional() });
app.post("/api/projects/:id/process/run", async (req, res) => {
  const { feedback } = body(Feedback, req);
  await runProcessStage(id(req), feedback || null);
  res.status(202).json({ ok: true });
});
app.post("/api/projects/:id/process/approve", async (req, res) => res.json(await approveProcess(id(req))));
app.post("/api/projects/:id/design/run", async (req, res) => {
  const { feedback, refreshResearch } = body(Feedback, req);
  await runDesignStage(id(req), { feedback: feedback || null, refreshResearch: !!refreshResearch });
  res.status(202).json({ ok: true });
});
app.post("/api/projects/:id/design/approve", async (req, res) => {
  await approveDesign(id(req));
  res.json(await getProject(id(req)));
});
app.post("/api/projects/:id/diagram/run", async (req, res) => {
  const { feedback } = body(Feedback, req);
  await runDiagramStage(id(req), feedback || null);
  res.status(202).json({ ok: true });
});
app.post("/api/projects/:id/diagram/approve", async (req, res) => res.json(await approveDiagram(id(req))));

app.get("/api/projects/:id/report.md", async (req, res) => {
  const p = await getProject(id(req));
  res.type("text/markdown").setHeader("Content-Disposition", `attachment; filename="${p.name.replace(/[^a-z0-9-_ ]/gi, "")}.md"`);
  res.send(renderReport(p, await getConfig()));
});

// Server-sent events: history first, then live agent activity.
app.get("/api/projects/:id/events", async (req, res) => {
  const pid = id(req);
  await getProject(pid);
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  for (const ev of await getEvents(pid)) res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const onEvent = (ev: unknown) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  bus.on(pid, onEvent);
  const ping = setInterval(() => res.write(": ping\n\n"), 20000);
  req.on("close", () => {
    clearInterval(ping);
    bus.off(pid, onEvent);
  });
});

// ── static web app (production) ──
const dist = path.resolve("dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: (err as Error).message ?? "Internal error" });
});

// Runs interrupted by a restart can't resume; surface them as errors.
for (const p of await listProjects()) {
  const stuck = (["process", "design", "diagram"] as const).filter((s) => p[s].status === "running");
  if (stuck.length) {
    await updateProject(p.id, (x) => {
      for (const s of stuck) {
        x[s].status = "error";
        x[s].error = "Interrupted by a server restart. Run the stage again.";
      }
    });
  }
}

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  console.log(`Buzzin API on http://localhost:${port} · model ${MODEL}${MOCK ? " · DEMO MODE (BUZZIN_MOCK=1)" : ""}`);
});
