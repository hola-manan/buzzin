import { test } from "node:test";
import assert from "node:assert/strict";
import type { Listing, Team } from "./marketplace.js";
import { addDays, committedFte, computeMatch, peakCommittedFte, techMatches, techTokens } from "./match.js";
import { validateFit, verdictFor } from "../server/agents/fitAssessor.js";

const team = (over: Partial<Team> = {}): Team => ({
  id: "t1",
  name: "T",
  lead: "",
  description: "",
  capacity: { totalFte: 6, availableFrom: "2027-01-01" },
  dayRate: 500,
  currency: "USD",
  skills: [
    { name: "Spring Boot", level: "expert", years: 5 },
    { name: "Postgres", level: "proficient", years: 3 },
    { name: "React", level: "familiar", years: 1 },
  ],
  history: [
    { id: "h1", title: "A", client: "", year: 2025, summary: "", technologies: ["Spring Boot", "PostgreSQL"], outcome: "" },
    { id: "h2", title: "B", client: "", year: 2024, summary: "", technologies: ["Angular"], outcome: "" },
  ],
  createdAt: "",
  updatedAt: "",
  ...over,
});

const listing = (over: Partial<Listing> = {}): Listing => ({
  id: "l1",
  title: "L",
  businessUnit: "",
  contact: "",
  summary: "s",
  requirements: ["r"],
  techNeeds: [
    { name: "Spring Boot", version: "3.5", importance: "must" },
    { name: "PostgreSQL", version: "17", importance: "must" },
    { name: "Apache Kafka", version: "4.1", importance: "must" },
    { name: "React", version: "19.2", importance: "nice" },
  ],
  currency: "USD",
  budget: 100000,
  value: { amount: null, description: "" },
  timeline: { startBy: "2027-02-01", durationWeeks: 10 },
  estimatedFte: 4,
  projectId: null,
  status: "open",
  awardedInterestId: null,
  interests: [],
  createdAt: "",
  updatedAt: "",
  ...over,
});

test("technology names match on normalised tokens, versions and vendor prefixes ignored", () => {
  assert.deepEqual([...techTokens("Apache Kafka 4.1")], ["kafka"]);
  assert.deepEqual([...techTokens("Node.js 24 LTS")], ["nodejs"]);
  assert.ok(techMatches("Kafka", "Apache Kafka"));
  assert.ok(techMatches("Postgres", "PostgreSQL 17"));
  assert.ok(techMatches("Kong", "Kong Gateway"));
  assert.ok(techMatches("k8s", "Kubernetes"));
  assert.ok(!techMatches("API Gateway", "Kong Gateway"));
  assert.ok(!techMatches("Java", "JavaScript"));
  assert.ok(!techMatches("", "React"));
});

test("match score weighs must-haves double and skill levels", () => {
  const m = computeMatch(listing(), team(), []);
  // skills: must SB expert 2*1 + must PG proficient 2*.8 + must Kafka 0 + nice React familiar 1*.5 = 4.1 / 7
  assert.equal(m.skillCoverage, Math.round((4.1 / 7) * 100) / 100);
  assert.equal(m.mustHaveCoverage, 0.67);
  assert.deepEqual(m.missing, [{ need: "Apache Kafka", importance: "must" }]);
  assert.deepEqual(m.relevantWork, ["A"]);
  assert.equal(m.historyRelevance, 0.33);
  assert.equal(m.capacityFit, 1);
  assert.equal(m.score, Math.round(100 * (0.55 * (4.1 / 7) + 0.2 * (1 / 3) + 0.25 * 1)));
});

test("late availability halves capacity fit", () => {
  const m = computeMatch(listing(), team({ capacity: { totalFte: 6, availableFrom: "2027-03-01" } }), []);
  assert.equal(m.startsLate, true);
  assert.equal(m.capacityFit, 0.5);
});

test("awarded engagements commit FTE only inside their window", () => {
  const awarded = listing({
    id: "l0",
    status: "awarded",
    awardedInterestId: "i0",
    interests: [
      {
        id: "i0", teamId: "t1", pitch: "p", approach: "a", proposedFte: 5, proposedCost: 1, proposedStart: "2027-01-15", durationWeeks: 4,
        status: "selected", match: computeMatch(listing(), team(), []), assessment: null, assessmentStatus: "done", assessmentError: null, submittedAt: "", updatedAt: "",
      },
    ],
  });
  const all = [awarded];
  assert.equal(committedFte("t1", all, "2027-01-14"), 0);
  assert.equal(committedFte("t1", all, "2027-01-15"), 5);
  assert.equal(committedFte("t1", all, addDays("2027-01-15", 27)), 5);
  assert.equal(committedFte("t1", all, addDays("2027-01-15", 28)), 0);
  // a window that starts before the engagement but overlaps it sees the peak
  assert.equal(peakCommittedFte("t1", all, "2027-01-01", 3), 5);
  assert.equal(peakCommittedFte("t1", all, "2027-02-12", 3), 0);
  // the listing being matched never counts against itself
  assert.equal(committedFte("t1", all, "2027-01-20", "l0"), 0);
  const m = computeMatch(listing({ timeline: { startBy: "2027-01-01", durationWeeks: 8 } }), team({ capacity: { totalFte: 6, availableFrom: "2026-12-01" } }), all);
  assert.equal(m.availableFte, 1);
  assert.equal(m.capacityFit, 0.25);
});

test("fit assessment verdict must match its score", () => {
  assert.equal(verdictFor(70), "strong");
  assert.equal(verdictFor(39), "weak");
  assert.equal(verdictFor(55), "possible");
  const ok = { fitScore: 72, verdict: "strong" as const, summary: "s", strengths: ["a"], risks: [], questionsForTeam: ["q1", "q2"] };
  assert.deepEqual(validateFit(ok), []);
  assert.ok(validateFit({ ...ok, verdict: "possible" }).some((e) => e.includes('"strong"')));
  assert.ok(validateFit({ ...ok, questionsForTeam: ["q"] }).length > 0);
});
