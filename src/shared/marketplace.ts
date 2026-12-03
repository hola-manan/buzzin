/**
 * Marketplace domain model: business teams post listings, tech teams express interest
 * with a proposal, business picks one. Interests live inside their listing so a status
 * change and an award are one atomic write.
 */
import { z } from "zod";

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const Text = (max: number) => z.string().trim().max(max);
const Name = z.string().trim().min(1).max(120);

export const Currency = z.enum(["USD", "EUR", "GBP", "INR"]);
export type Currency = z.infer<typeof Currency>;

// ───────────────────────────── Teams ─────────────────────────────

export const SkillLevel = z.enum(["familiar", "proficient", "expert"]);
export type SkillLevel = z.infer<typeof SkillLevel>;

export const TeamSkill = z.object({
  name: z.string().trim().min(1).max(80),
  level: SkillLevel,
  years: z.number().min(0).max(50),
});
export type TeamSkill = z.infer<typeof TeamSkill>;

export const WorkItem = z.object({
  id: z.string().min(1).max(40),
  title: Name,
  client: Text(120),
  year: z.number().int().min(1990).max(2100),
  summary: Text(2000),
  technologies: z.array(z.string().trim().min(1).max(80)).max(30),
  outcome: Text(1000),
});
export type WorkItem = z.infer<typeof WorkItem>;

export const TeamInput = z.object({
  name: Name,
  lead: Text(120),
  description: Text(2000),
  capacity: z.object({
    totalFte: z.number().min(0.5).max(500).describe("People the team can put on marketplace work"),
    availableFrom: IsoDate,
  }),
  dayRate: z.number().min(0).nullable().describe("Blended day rate per FTE, used to prefill proposals"),
  currency: Currency,
  skills: z.array(TeamSkill).max(60),
  history: z.array(WorkItem).max(40),
});
export type TeamInput = z.infer<typeof TeamInput>;

export const Team = TeamInput.extend({ id: z.string(), createdAt: z.string(), updatedAt: z.string() });
export type Team = z.infer<typeof Team>;

// ───────────────────────────── Matching + AI fit ─────────────────────────────

export const MatchBreakdown = z.object({
  score: z.number().describe("0-100, deterministic"),
  skillCoverage: z.number(),
  mustHaveCoverage: z.number(),
  historyRelevance: z.number(),
  capacityFit: z.number(),
  availableFte: z.number().describe("Team FTE free at the listing's start date"),
  startsLate: z.boolean(),
  matched: z.array(z.object({ need: z.string(), skill: z.string(), level: SkillLevel, importance: z.enum(["must", "nice"]) })),
  missing: z.array(z.object({ need: z.string(), importance: z.enum(["must", "nice"]) })),
  relevantWork: z.array(z.string()),
});
export type MatchBreakdown = z.infer<typeof MatchBreakdown>;

export const FitAssessment = z.object({
  fitScore: z.number().describe("0-100 overall judgement of how well this team and proposal fit the project"),
  verdict: z.enum(["strong", "possible", "weak"]).describe("strong >= 70, weak < 40, possible otherwise"),
  summary: z.string().describe("Two or three sentences a business stakeholder can read"),
  strengths: z.array(z.string()),
  risks: z.array(z.string()),
  questionsForTeam: z.array(z.string()).describe("Questions the business should ask before selecting this team"),
});
export type FitAssessment = z.infer<typeof FitAssessment>;

// ───────────────────────────── Listings + interests ─────────────────────────────

export const TechNeed = z.object({
  name: z.string().trim().min(1).max(80),
  version: z.string().trim().max(40).nullable(),
  importance: z.enum(["must", "nice"]),
});
export type TechNeed = z.infer<typeof TechNeed>;

export const ListingInput = z.object({
  title: Name,
  businessUnit: Text(120),
  contact: Text(120),
  summary: z.string().trim().min(1).max(4000),
  requirements: z.array(z.string().trim().min(1).max(600)).min(1).max(80),
  techNeeds: z.array(TechNeed).max(40),
  currency: Currency,
  budget: z.number().positive(),
  value: z.object({
    amount: z.number().min(0).nullable().describe("Expected annual business value"),
    description: Text(2000),
  }),
  timeline: z.object({ startBy: IsoDate, durationWeeks: z.number().int().min(1).max(260) }),
  estimatedFte: z.number().min(0.5).max(200),
  projectId: z.string().nullable(),
});
export type ListingInput = z.infer<typeof ListingInput>;

export const InterestInput = z.object({
  teamId: z.string().min(1),
  pitch: z.string().trim().min(1).max(2000),
  approach: z.string().trim().min(1).max(6000),
  proposedFte: z.number().min(0.5).max(200),
  proposedCost: z.number().min(0),
  proposedStart: IsoDate,
  durationWeeks: z.number().int().min(1).max(260),
});
export type InterestInput = z.infer<typeof InterestInput>;

export const InterestStatus = z.enum(["submitted", "shortlisted", "declined", "selected", "not_selected", "withdrawn"]);
export type InterestStatus = z.infer<typeof InterestStatus>;

export const Interest = InterestInput.extend({
  id: z.string(),
  status: InterestStatus,
  match: MatchBreakdown,
  assessment: FitAssessment.nullable(),
  assessmentStatus: z.enum(["pending", "done", "error"]),
  assessmentError: z.string().nullable(),
  submittedAt: z.string(),
  updatedAt: z.string(),
});
export type Interest = z.infer<typeof Interest>;

export const ListingStatus = z.enum(["open", "awarded", "closed"]);
export type ListingStatus = z.infer<typeof ListingStatus>;

export const Listing = ListingInput.extend({
  id: z.string(),
  status: ListingStatus,
  awardedInterestId: z.string().nullable(),
  interests: z.array(Interest),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Listing = z.infer<typeof Listing>;
