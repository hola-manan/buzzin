/** End-to-end marketplace flow over HTTP against a temp data dir, in demo mode (no model calls). */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const dataDir = mkdtempSync(path.join(tmpdir(), "buzzin-market-"));
process.env.BUZZIN_DATA = dataDir;
process.env.BUZZIN_MOCK_FAST = "1";

let server: Server;
let base = "";
const call = async (method: string, url: string, body?: unknown) => {
  const res = await fetch(base + url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: res.status === 204 ? null : await res.json() };
};

before(async () => {
  const { default: express } = await import("express");
  const { __setMock } = await import("./llm/runAgent.js");
  __setMock(true);
  const { marketRouter } = await import("./market.js");
  const { HttpError } = await import("./store.js");
  const app = express();
  app.use(express.json());
  app.use("/api", marketRouter);
  app.use((err: unknown, _q: unknown, res: any, _n: unknown) => res.status(err instanceof HttpError ? err.status : 500).json({ error: (err as Error).message }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server?.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const teamInput = (name: string, totalFte: number, skills: [string, "expert" | "proficient" | "familiar"][]) => ({
  name,
  lead: "Lead",
  description: "",
  capacity: { totalFte, availableFrom: "2027-01-01" },
  dayRate: 500,
  currency: "USD",
  skills: skills.map(([n, level]) => ({ name: n, level, years: 3 })),
  history: [],
});
const listingInput = (title: string, fte = 3) => ({
  title,
  businessUnit: "Ops",
  contact: "",
  summary: "Do the thing",
  requirements: ["One", "Two"],
  techNeeds: [
    { name: "Spring Boot", version: "3.5", importance: "must" },
    { name: "PostgreSQL", version: "17", importance: "nice" },
  ],
  currency: "USD",
  budget: 100000,
  value: { amount: 250000, description: "Saves money" },
  timeline: { startBy: "2027-02-01", durationWeeks: 10 },
  estimatedFte: fte,
  projectId: null,
});
const proposal = (teamId: string, fte = 3) => ({ teamId, pitch: "Pick us", approach: "Plan", proposedFte: fte, proposedCost: 90000, proposedStart: "2027-02-01", durationWeeks: 10 });
const waitAssessed = async (lid: string) => {
  for (let k = 0; k < 50; k++) {
    const { json } = await call("GET", `/api/listings/${lid}`);
    if (json.listing.interests.every((i: any) => i.assessmentStatus !== "pending")) return json;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("assessment never finished");
};

test("post → interest → assess → shortlist → award → capacity committed", async () => {
  const a = (await call("POST", "/api/teams", teamInput("Alpha", 4, [["Spring Boot", "expert"], ["Postgres", "proficient"]]))).json;
  const b = (await call("POST", "/api/teams", teamInput("Beta", 6, [["React", "expert"]]))).json;
  assert.ok(a.id && b.id);

  const bad = await call("POST", "/api/listings", { ...listingInput("x"), budget: 0 });
  assert.equal(bad.status, 400);
  const l = (await call("POST", "/api/listings", listingInput("Payments"))).json;
  assert.equal(l.status, "open");

  // team-scoped browse returns a match per listing
  const browse = (await call("GET", `/api/listings?teamId=${a.id}`)).json;
  assert.equal(browse[0].match.mustHaveCoverage, 1);

  const ia = await call("POST", `/api/listings/${l.id}/interests`, proposal(a.id));
  assert.equal(ia.status, 201);
  assert.equal(ia.json.assessmentStatus, "pending");
  assert.equal((await call("POST", `/api/listings/${l.id}/interests`, proposal(a.id))).status, 409, "one live interest per team");
  assert.equal((await call("POST", `/api/listings/${l.id}/interests`, proposal(a.id, 9))).status, 400, "more FTE than the team has");
  const ib = (await call("POST", `/api/listings/${l.id}/interests`, proposal(b.id))).json;

  const detail = await waitAssessed(l.id);
  const [xa, xb] = ["Alpha", "Beta"].map((n) => detail.listing.interests.find((i: any) => detail.teams[i.teamId].name === n));
  assert.ok(xa.match.score > xb.match.score);
  assert.equal(xa.assessment.verdict, xa.assessment.fitScore >= 70 ? "strong" : xa.assessment.fitScore < 40 ? "weak" : "possible");

  // sealed: a team only sees its own proposal
  const asB = (await call("GET", `/api/listings/${l.id}?teamId=${b.id}`)).json;
  assert.deepEqual(asB.listing.interests.map((i: any) => i.teamId), [b.id]);
  assert.equal(asB.interestCount, 2);

  assert.equal((await call("PATCH", `/api/listings/${l.id}/interests/${ib.id}`, { status: "shortlisted" })).status, 200);
  assert.equal((await call("PATCH", `/api/listings/${l.id}/interests/${ia.json.id}`, { status: "shortlisted" })).status, 200);

  const awarded = await call("POST", `/api/listings/${l.id}/interests/${ia.json.id}/select`);
  assert.equal(awarded.status, 200);
  assert.equal(awarded.json.status, "awarded");
  assert.deepEqual(awarded.json.interests.map((i: any) => i.status).sort(), ["not_selected", "selected"]);
  assert.equal((await call("POST", `/api/listings/${l.id}/interests/${ib.id}/select`)).status, 409, "already awarded");
  assert.equal((await call("POST", `/api/listings/${l.id}/interests/${ib.id}/withdraw`)).status, 409);

  // Alpha now has 1 of 4 FTE free in that window: a second 3-FTE listing can't be awarded to it.
  const l2 = (await call("POST", "/api/listings", listingInput("Ledger"))).json;
  const m2 = (await call("GET", `/api/listings/${l2.id}?teamId=${a.id}`)).json.match;
  assert.equal(m2.availableFte, 1);
  const i2 = (await call("POST", `/api/listings/${l2.id}/interests`, proposal(a.id))).json;
  const over = await call("POST", `/api/listings/${l2.id}/interests/${i2.id}/select`);
  assert.equal(over.status, 409);
  assert.match(over.json.error, /1 FTE free/);

  // team page shows the commitment; awarded teams can't be deleted
  const ta = (await call("GET", `/api/teams/${a.id}`)).json;
  assert.equal(ta.engagements.length, 1);
  assert.equal((await call("DELETE", `/api/teams/${a.id}`)).status, 409);

  // withdraw, close, reopen
  assert.equal((await call("POST", `/api/listings/${l2.id}/interests/${i2.id}/withdraw`)).json.interests[0].status, "withdrawn");
  assert.equal((await call("POST", `/api/listings/${l2.id}/close`)).json.status, "closed");
  assert.equal((await call("POST", `/api/listings/${l2.id}/interests`, proposal(b.id))).status, 409, "closed listings take no interest");
  assert.equal((await call("POST", `/api/listings/${l2.id}/reopen`)).json.status, "open");
});
