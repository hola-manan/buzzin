import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { MOCK, MODEL } from "./llm/runAgent.js";
import { marketRouter, recoverAssessments } from "./market.js";
import { seedMarketplace } from "./mock/marketSeed.js";
import { HttpError } from "./store.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/meta", (_req, res) => res.json({ mock: MOCK, model: MODEL }));
app.use("/api", marketRouter);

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

await recoverAssessments();
// Demo data: always in demo mode, or on request (BUZZIN_SEED=1). Only seeds an empty store.
if (MOCK || process.env.BUZZIN_SEED === "1") await seedMarketplace();

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  console.log(`Buzzin Marketplace on http://localhost:${port} · model ${MODEL}${MOCK ? " · DEMO MODE (BUZZIN_MOCK=1)" : ""}`);
});
