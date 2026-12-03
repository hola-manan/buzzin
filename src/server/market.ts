/** Marketplace API: teams, listings, interests, award. Mounted under /api. */
import { Router, type Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  InterestInput,
  ListingInput,
  TeamInput,
  type Interest,
  type Listing,
  type Team,
} from "../shared/marketplace.js";
import { addDays, committedFte, computeMatch, engagements, isActive, peakCommittedFte, today } from "../shared/match.js";
import { runFitAssessor } from "./agents/fitAssessor.js";
import { body } from "./http.js";
import { getProject, HttpError, listingStore, teamStore } from "./store.js";

export const marketRouter = Router();
const newId = () => randomUUID().slice(0, 8);
const param = (req: Request, k: string) => String(req.params[k]);
const now = () => new Date().toISOString();

/** Capacity-sensitive writes (award) are serialised across all listings. */
let marketChain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = marketChain.catch(() => {}).then(fn);
  marketChain = next;
  return next;
}

async function teamCapacity(team: Team, listings: Listing[]) {
  const committed = committedFte(team.id, listings, today());
  return { committedFte: committed, availableFte: Math.max(0, team.capacity.totalFte - committed) };
}

// ───────────────────────────── AI fit assessments (async) ─────────────────────────────

const assessing = new Set<string>();

function assess(listingId: string, interestId: string) {
  if (assessing.has(interestId)) return;
  assessing.add(interestId);
  void (async () => {
    try {
      const listing = await listingStore.get(listingId);
      const interest = listing.interests.find((i) => i.id === interestId);
      if (!interest) return;
      const team = await teamStore.get(interest.teamId);
      const project = listing.projectId ? await getProject(listing.projectId).catch(() => null) : null;
      const result = await runFitAssessor({ listing, team, interest, design: project?.design.design ?? null, emit: () => {} });
      await listingStore.update(listingId, (l) => {
        const i = l.interests.find((x) => x.id === interestId);
        if (i) Object.assign(i, { assessment: result, assessmentStatus: "done", assessmentError: null, updatedAt: now() });
      });
    } catch (e) {
      console.error(`Fit assessment ${interestId} failed:`, (e as Error).message);
      await listingStore
        .update(listingId, (l) => {
          const i = l.interests.find((x) => x.id === interestId);
          if (i) Object.assign(i, { assessmentStatus: "error", assessmentError: (e as Error).message, updatedAt: now() });
        })
        .catch(() => {});
    } finally {
      assessing.delete(interestId);
    }
  })();
}

/** Assessments interrupted by a restart are queued again. */
export async function recoverAssessments() {
  for (const l of await listingStore.list()) {
    for (const i of l.interests) if (i.assessmentStatus === "pending") assess(l.id, i.id);
  }
}

// ───────────────────────────── teams ─────────────────────────────

marketRouter.get("/teams", async (_req, res) => {
  const [teams, listings] = await Promise.all([teamStore.list(), listingStore.list()]);
  res.json(
    await Promise.all(
      teams.map(async (t) => ({
        ...t,
        ...(await teamCapacity(t, listings)),
        activeInterests: listings.filter((l) => l.status === "open" && l.interests.some((i) => i.teamId === t.id && isActive(i))).length,
        engagements: engagements(t.id, listings).length,
      })),
    ),
  );
});

marketRouter.post("/teams", async (req, res) => {
  const input = body(TeamInput, req);
  const t: Team = { ...input, id: newId(), createdAt: now(), updatedAt: now() };
  res.status(201).json(await teamStore.create(t));
});

marketRouter.get("/teams/:id", async (req, res) => {
  const [team, listings] = await Promise.all([teamStore.get(param(req, "id")), listingStore.list()]);
  res.json({
    team,
    ...(await teamCapacity(team, listings)),
    engagements: engagements(team.id, listings),
    interests: listings.flatMap((l) =>
      l.interests
        .filter((i) => i.teamId === team.id)
        .map((i) => ({ listingId: l.id, listingTitle: l.title, listingStatus: l.status, interestId: i.id, status: i.status, score: i.match.score, submittedAt: i.submittedAt })),
    ),
  });
});

marketRouter.put("/teams/:id", async (req, res) => {
  const input = body(TeamInput, req);
  const team = await teamStore.update(param(req, "id"), (t) => void Object.assign(t, input));
  // Skills, history and capacity feed the match: refresh it on the team's live interests.
  const listings = await listingStore.list();
  for (const l of listings.filter((x) => x.status === "open" && x.interests.some((i) => i.teamId === team.id && isActive(i)))) {
    await listingStore.update(l.id, (x) => {
      for (const i of x.interests) if (i.teamId === team.id && isActive(i)) i.match = computeMatch(x, team, listings);
    });
  }
  res.json(team);
});

marketRouter.delete("/teams/:id", async (req, res) => {
  const id = param(req, "id");
  await teamStore.get(id);
  const listings = await listingStore.list();
  const busy = listings.some((l) => (l.status === "open" && l.interests.some((i) => i.teamId === id && isActive(i))) || engagements(id, listings).length > 0);
  if (busy) throw new HttpError(409, "This team has live interests or awarded work. Withdraw its interests first; awarded teams can't be deleted.");
  await teamStore.remove(id);
  res.status(204).end();
});

// ───────────────────────────── listings ─────────────────────────────

marketRouter.get("/listings", async (req, res) => {
  const teamId = typeof req.query.teamId === "string" ? req.query.teamId : null;
  const [listings, teams] = await Promise.all([listingStore.list(), teamStore.list()]);
  const team = teamId ? teams.find((t) => t.id === teamId) : undefined;
  res.json(
    listings.map(({ interests, ...l }) => {
      const mine = team ? interests.filter((i) => i.teamId === team.id).at(-1) : undefined;
      const awarded = interests.find((i) => i.id === l.awardedInterestId);
      return {
        ...l,
        interestCount: interests.filter((i) => i.status !== "withdrawn").length,
        myInterest: mine ? { id: mine.id, status: mine.status } : null,
        match: team ? computeMatch({ ...l, id: l.id }, team, listings) : null,
        awardedTeam: awarded ? { id: awarded.teamId, name: teams.find((t) => t.id === awarded.teamId)?.name ?? "Deleted team" } : null,
      };
    }),
  );
});

/** Prefill a listing from a Buzzin project's analysis and technical design. */
marketRouter.get("/listings/draft-from-project/:projectId", async (req, res) => {
  const p = await getProject(param(req, "projectId"));
  const a = p.process.analysis;
  const d = p.design.design;
  if (!a || !d) throw new HttpError(409, "The project needs a process analysis and a technical design first.");
  const seen = new Set<string>();
  const techNeeds = d.components.flatMap((c) => {
    if (!c.technology || seen.has(c.technology.catalogId)) return [];
    seen.add(c.technology.catalogId);
    return [{ name: c.technology.name, version: c.technology.version, importance: "must" as const }];
  });
  const draft: Omit<ListingInput, "budget"> & { budget: number | null } = {
    title: p.name,
    businessUnit: "",
    contact: a.process.owner ?? "",
    summary: a.summary,
    requirements: [
      ...a.process.steps.map((s) => `${s.name}: ${s.description}`),
      ...d.nfrs.map((n) => `${n.category.replace("_", " ")}: ${n.requirement}`),
      ...d.techGaps.map((g) => `Capability gap: ${g.need} (${g.suggestion})`),
    ].map((r) => r.slice(0, 600)),
    techNeeds,
    currency: "USD",
    budget: null,
    value: { amount: null, description: a.process.outcome },
    timeline: { startBy: addDays(today(), 30), durationWeeks: 16 },
    estimatedFte: Math.min(12, Math.max(2, Math.round(d.components.filter((c) => c.kind !== "external").length / 3))),
    projectId: p.id,
  };
  res.json(draft);
});

marketRouter.post("/listings", async (req, res) => {
  const input = body(ListingInput, req);
  if (input.projectId) await getProject(input.projectId);
  const l: Listing = { ...input, id: newId(), status: "open", awardedInterestId: null, interests: [], createdAt: now(), updatedAt: now() };
  res.status(201).json(await listingStore.create(l));
});

marketRouter.get("/listings/:id", async (req, res) => {
  const teamId = typeof req.query.teamId === "string" ? req.query.teamId : null;
  const [listing, teams, listings] = await Promise.all([listingStore.get(param(req, "id")), teamStore.list(), listingStore.list()]);
  const team = teamId ? teams.find((t) => t.id === teamId) : undefined;
  const project = listing.projectId ? await getProject(listing.projectId).catch(() => null) : null;
  const ids = new Set(listing.interests.map((i) => i.teamId));
  res.json({
    // Sealed proposals: a team only ever sees its own interest.
    listing: teamId ? { ...listing, interests: listing.interests.filter((i) => i.teamId === teamId) } : listing,
    interestCount: listing.interests.filter((i) => i.status !== "withdrawn").length,
    teams: Object.fromEntries(
      await Promise.all(
        teams.filter((t) => ids.has(t.id) || t.id === teamId).map(async (t) => [t.id, { ...t, ...(await teamCapacity(t, listings)) }] as const),
      ),
    ),
    match: team ? computeMatch(listing, team, listings) : null,
    project: project && { id: project.id, name: project.name, design: project.design.status, diagram: project.diagram.status },
  });
});

marketRouter.put("/listings/:id", async (req, res) => {
  const input = body(ListingInput, req);
  const [teams, listings] = await Promise.all([teamStore.list(), listingStore.list()]);
  res.json(
    await listingStore.update(param(req, "id"), (l) => {
      if (l.status !== "open") throw new HttpError(409, "Only open listings can be edited.");
      Object.assign(l, input);
      for (const i of l.interests) {
        const t = teams.find((x) => x.id === i.teamId);
        if (t && isActive(i)) i.match = computeMatch(l, t, listings);
      }
    }),
  );
});

marketRouter.post("/listings/:id/close", async (req, res) => {
  res.json(
    await listingStore.update(param(req, "id"), (l) => {
      if (l.status !== "open") throw new HttpError(409, "Only open listings can be closed.");
      l.status = "closed";
    }),
  );
});
marketRouter.post("/listings/:id/reopen", async (req, res) => {
  res.json(
    await listingStore.update(param(req, "id"), (l) => {
      if (l.status !== "closed") throw new HttpError(409, "Only closed listings can be reopened.");
      l.status = "open";
    }),
  );
});
marketRouter.delete("/listings/:id", async (req, res) => {
  await listingStore.get(param(req, "id"));
  await listingStore.remove(param(req, "id"));
  res.status(204).end();
});

// ───────────────────────────── interests ─────────────────────────────

marketRouter.post("/listings/:id/interests", async (req, res) => {
  const input = body(InterestInput, req);
  const [team, listings] = await Promise.all([teamStore.get(input.teamId), listingStore.list()]);
  if (input.proposedFte > team.capacity.totalFte) throw new HttpError(400, `${team.name} has ${team.capacity.totalFte} FTE in total; it can't propose ${input.proposedFte}.`);
  let created: Interest | undefined;
  const listing = await listingStore.update(param(req, "id"), (l) => {
    if (l.status !== "open") throw new HttpError(409, "This listing is no longer open.");
    if (l.interests.some((i) => i.teamId === team.id && i.status !== "withdrawn")) throw new HttpError(409, `${team.name} has already expressed interest in this listing.`);
    created = {
      ...input,
      id: newId(),
      status: "submitted",
      match: computeMatch(l, team, listings),
      assessment: null,
      assessmentStatus: "pending",
      assessmentError: null,
      submittedAt: now(),
      updatedAt: now(),
    };
    l.interests.push(created);
  });
  assess(listing.id, created!.id);
  res.status(201).json(created);
});

function updateInterest(listingId: string, interestId: string, fn: (i: Interest, l: Listing) => void) {
  return listingStore.update(listingId, (l) => {
    const i = l.interests.find((x) => x.id === interestId);
    if (!i) throw new HttpError(404, "Interest not found");
    fn(i, l);
    i.updatedAt = now();
  });
}

/** Business triage: shortlist, decline, or move back to submitted. */
marketRouter.patch("/listings/:id/interests/:iid", async (req, res) => {
  const { status } = body(z.object({ status: z.enum(["submitted", "shortlisted", "declined"]) }), req);
  res.json(
    await updateInterest(param(req, "id"), param(req, "iid"), (i, l) => {
      if (l.status !== "open") throw new HttpError(409, "This listing is no longer open.");
      if (!["submitted", "shortlisted", "declined"].includes(i.status)) throw new HttpError(409, `A ${i.status.replace("_", " ")} interest can't be changed.`);
      i.status = status;
    }),
  );
});

marketRouter.post("/listings/:id/interests/:iid/withdraw", async (req, res) => {
  res.json(
    await updateInterest(param(req, "id"), param(req, "iid"), (i, l) => {
      if (l.status === "awarded") throw new HttpError(409, "The listing has already been awarded.");
      if (!isActive(i)) throw new HttpError(409, `A ${i.status.replace("_", " ")} interest can't be withdrawn.`);
      i.status = "withdrawn";
    }),
  );
});

/** Award: select one team, close out the rest, and commit the team's capacity. */
marketRouter.post("/listings/:id/interests/:iid/select", async (req, res) => {
  const listingId = param(req, "id");
  const interestId = param(req, "iid");
  const result = await serial(async () => {
    const [listing, listings] = await Promise.all([listingStore.get(listingId), listingStore.list()]);
    const i = listing.interests.find((x) => x.id === interestId);
    if (!i) throw new HttpError(404, "Interest not found");
    if (listing.status !== "open") throw new HttpError(409, "This listing is no longer open.");
    if (!isActive(i)) throw new HttpError(409, `A ${i.status.replace("_", " ")} interest can't be selected.`);
    const team = await teamStore.get(i.teamId);
    const peak = peakCommittedFte(team.id, listings, i.proposedStart, i.durationWeeks, listing.id);
    if (peak + i.proposedFte > team.capacity.totalFte) {
      throw new HttpError(
        409,
        `${team.name} has ${team.capacity.totalFte - peak} FTE free between ${i.proposedStart} and ${addDays(i.proposedStart, i.durationWeeks * 7)}, less than the ${i.proposedFte} FTE proposed. Ask the team to revise or free up capacity.`,
      );
    }
    return listingStore.update(listingId, (l) => {
      l.status = "awarded";
      l.awardedInterestId = interestId;
      for (const x of l.interests) {
        if (x.id === interestId) x.status = "selected";
        else if (isActive(x)) x.status = "not_selected";
        x.updatedAt = now();
      }
    });
  });
  res.json(result);
});

marketRouter.post("/listings/:id/interests/:iid/assess", async (req, res) => {
  const l = await updateInterest(param(req, "id"), param(req, "iid"), (i) => {
    if (assessing.has(i.id)) throw new HttpError(409, "An assessment is already running.");
    i.assessmentStatus = "pending";
    i.assessmentError = null;
  });
  assess(l.id, param(req, "iid"));
  res.status(202).json({ ok: true });
});
