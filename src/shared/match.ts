/**
 * Deterministic team ↔ listing matching. Same inputs, same score — the AI Fit Assessor
 * adds judgement on top but never replaces these numbers.
 */
import type { Interest, Listing, ListingInput, MatchBreakdown, SkillLevel, Team } from "./marketplace.js";

/** An interest that still competes for the listing. */
export const isActive = (i: Pick<Interest, "status">) => i.status === "submitted" || i.status === "shortlisted";

const ALIASES: Record<string, string> = {
  postgres: "postgresql",
  pg: "postgresql",
  k8s: "kubernetes",
  js: "javascript",
  ts: "typescript",
  reactjs: "react",
  node: "nodejs",
  golang: "go",
};
const STOP = new Set(["apache", "the", "and", "lts", "framework", "platform", "server", "v"]);

/** "Apache Kafka 4.1" → {kafka}; "Node.js" → {nodejs}; "Kong Gateway" → {kong, gateway}. */
export function techTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/\.(?=[a-z])/g, "")
      .split(/[^a-z0-9+#]+/)
      .filter(Boolean)
      .map((t) => ALIASES[t] ?? t)
      .filter((t) => !STOP.has(t) && !/^\d[\d.x]*$/.test(t)),
  );
}

/** Two technology names match when one's tokens are a subset of the other's. */
export function techMatches(a: string, b: string): boolean {
  const A = techTokens(a);
  const B = techTokens(b);
  if (!A.size || !B.size) return false;
  const sub = (x: Set<string>, y: Set<string>) => [...x].every((t) => y.has(t));
  return sub(A, B) || sub(B, A);
}

export const LEVEL_WEIGHT: Record<SkillLevel, number> = { familiar: 0.5, proficient: 0.8, expert: 1 };
const NEED_WEIGHT = { must: 2, nice: 1 } as const;
export const SCORE_WEIGHTS = { skills: 0.55, history: 0.2, capacity: 0.25 } as const;

const DAY = 86_400_000;
const toDay = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(toDay(d) + n * DAY).toISOString().slice(0, 10);
export const today = () => new Date().toISOString().slice(0, 10);

/** Awarded engagements of a team, from every listing it won. */
export function engagements(teamId: string, listings: Listing[]) {
  return listings.flatMap((l) => {
    if (l.status !== "awarded") return [];
    const i = l.interests.find((x) => x.id === l.awardedInterestId);
    if (!i || i.teamId !== teamId) return [];
    return [{ listingId: l.id, title: l.title, fte: i.proposedFte, start: i.proposedStart, end: addDays(i.proposedStart, i.durationWeeks * 7) }];
  });
}

/** FTE a team has committed on `at` (engagement windows are [start, end)). */
export function committedFte(teamId: string, listings: Listing[], at: string, excludeListingId?: string): number {
  const t = toDay(at);
  return engagements(teamId, listings)
    .filter((e) => e.listingId !== excludeListingId && toDay(e.start) <= t && t < toDay(e.end))
    .reduce((s, e) => s + e.fte, 0);
}

/** Peak FTE committed at any point in [from, from + weeks). */
export function peakCommittedFte(teamId: string, listings: Listing[], from: string, weeks: number, excludeListingId?: string): number {
  const end = addDays(from, weeks * 7);
  const points = [from, ...engagements(teamId, listings).map((e) => e.start).filter((s) => s > from && s < end)];
  return Math.max(0, ...points.map((p) => committedFte(teamId, listings, p, excludeListingId)));
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function computeMatch(
  listing: Pick<ListingInput, "techNeeds" | "timeline" | "estimatedFte"> & { id?: string },
  team: Team,
  allListings: Listing[],
): MatchBreakdown {
  const matched: MatchBreakdown["matched"] = [];
  const missing: MatchBreakdown["missing"] = [];
  let got = 0;
  let want = 0;
  let mustTotal = 0;
  let mustHit = 0;
  for (const need of listing.techNeeds) {
    const best = team.skills
      .filter((s) => techMatches(need.name, s.name))
      .sort((a, b) => LEVEL_WEIGHT[b.level] - LEVEL_WEIGHT[a.level] || b.years - a.years)[0];
    const w = NEED_WEIGHT[need.importance];
    want += w;
    if (need.importance === "must") mustTotal++;
    if (best) {
      got += w * LEVEL_WEIGHT[best.level];
      if (need.importance === "must") mustHit++;
      matched.push({ need: need.name, skill: best.name, level: best.level, importance: need.importance });
    } else {
      missing.push({ need: need.name, importance: need.importance });
    }
  }
  const skillCoverage = want ? got / want : 1;
  const mustHaveCoverage = mustTotal ? mustHit / mustTotal : 1;

  const relevant = listing.techNeeds.length
    ? team.history.filter((h) => h.technologies.some((t) => listing.techNeeds.some((n) => techMatches(n.name, t))))
    : team.history;
  const historyRelevance = clamp01(relevant.length / 3);

  const { startBy, durationWeeks } = listing.timeline;
  const availableFte = Math.max(0, team.capacity.totalFte - peakCommittedFte(team.id, allListings, startBy, durationWeeks, listing.id));
  const startsLate = team.capacity.availableFrom > startBy;
  const capacityFit = clamp01(availableFte / listing.estimatedFte) * (startsLate ? 0.5 : 1);

  const score = Math.round(
    100 * (SCORE_WEIGHTS.skills * skillCoverage + SCORE_WEIGHTS.history * historyRelevance + SCORE_WEIGHTS.capacity * capacityFit),
  );
  return {
    score,
    skillCoverage: r2(skillCoverage),
    mustHaveCoverage: r2(mustHaveCoverage),
    historyRelevance: r2(historyRelevance),
    capacityFit: r2(capacityFit),
    availableFte: r2(availableFte),
    startsLate,
    matched,
    missing,
    relevantWork: relevant.map((h) => h.title),
  };
}

/** Default proposal cost: day rate × FTE × 5 days × weeks. */
export const estimateCost = (dayRate: number | null, fte: number, weeks: number) => (dayRate ? Math.round(dayRate * fte * 5 * weeks) : 0);
