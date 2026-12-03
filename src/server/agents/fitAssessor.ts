import { FitAssessment, type Interest, type Listing, type MatchBreakdown, type Team } from "../../shared/marketplace.js";
import type { TechnicalDesign } from "../../shared/schemas.js";
import { runAgent, type Emit } from "../llm/runAgent.js";

const SYSTEM = `You are the Fit Assessor agent in Buzzin's internal project marketplace. Business teams post projects; internal tech teams express interest with a proposal; the business picks one team. You help the business decide by assessing one team's proposal against one project.

You get the listing, the team profile (capacity, skills with levels, history of work), the team's proposal, and a deterministic match breakdown that has already been computed. The match facts are authoritative: never claim the team has a skill listed as missing, or capacity it doesn't have. Add judgement the numbers can't:
- Does the history of work show the team has delivered something of similar shape, scale or domain, not just used the same tools?
- Is the proposed approach credible and specific to this project's requirements, or generic?
- Are the proposed FTE, start date and duration realistic for the scope? Does the cost fit the budget, and is it proportionate to the business value?
- Which must-have gaps are real delivery risks, and which can be closed by a short ramp-up?

Be concrete and fair; write for a business stakeholder, not an engineer. Keep strengths and risks to at most 5 each, and 2–5 questions the business should ask the team before selecting it.
Set fitScore 0–100 and the verdict consistently: strong >= 70, weak < 40, possible otherwise. Call submit_fit_assessment when done.`;

export function verdictFor(score: number): FitAssessment["verdict"] {
  return score >= 70 ? "strong" : score < 40 ? "weak" : "possible";
}

export function validateFit(a: FitAssessment): string[] {
  const errs: string[] = [];
  if (a.fitScore < 0 || a.fitScore > 100) errs.push("fitScore must be between 0 and 100.");
  if (a.verdict !== verdictFor(a.fitScore)) errs.push(`verdict must be "${verdictFor(a.fitScore)}" for fitScore ${a.fitScore} (strong >= 70, weak < 40).`);
  if (!a.strengths.length && !a.risks.length) errs.push("Give at least one strength or risk.");
  if (a.strengths.length > 5 || a.risks.length > 5) errs.push("At most 5 strengths and 5 risks.");
  if (a.questionsForTeam.length < 2 || a.questionsForTeam.length > 5) errs.push("Give 2–5 questionsForTeam.");
  return errs;
}

type Ctx = { listing: Listing; team: Team; interest: Interest; design: TechnicalDesign | null; emit: Emit };

export function runFitAssessor({ listing, team, interest, design, emit }: Ctx) {
  const { interests: _i, ...listingOnly } = listing;
  const { match, assessment: _a, assessmentStatus: _s, assessmentError: _e, status: _st, ...proposal } = interest;
  const designBrief = design && {
    overview: design.overview,
    architectureStyle: design.architectureStyle,
    components: design.components.map((c) => ({ name: c.name, kind: c.kind, technology: c.technology && `${c.technology.name} ${c.technology.version}` })),
    nfrs: design.nfrs.map((n) => `${n.category}: ${n.requirement}`),
  };
  return runAgent({
    agent: `Fit Assessor: ${team.name}`,
    system: SYSTEM,
    user: [
      `<listing>\n${JSON.stringify(listingOnly)}\n</listing>`,
      designBrief ? `<approved_technical_design>\n${JSON.stringify(designBrief)}\n</approved_technical_design>` : "",
      `<team>\n${JSON.stringify(team)}\n</team>`,
      `<proposal>\n${JSON.stringify(proposal)}\n</proposal>`,
      `<deterministic_match>\n${JSON.stringify(match)}\n</deterministic_match>`,
      "Assess this team's fit and submit your assessment.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    schema: FitAssessment,
    submitTool: { name: "submit_fit_assessment", description: "Submit the fit assessment for this team and proposal." },
    validate: validateFit,
    effort: "medium",
    maxSubmitAttempts: 3,
    emit,
    mock: () => mockFit(listing, team, interest),
  });
}

/** Demo-mode assessment derived from the deterministic facts. */
export function mockFit(listing: Listing, team: Team, interest: Interest): FitAssessment {
  const m: MatchBreakdown = interest.match;
  const overBudget = interest.proposedCost > listing.budget;
  const late = interest.proposedStart > listing.timeline.startBy;
  const short = interest.proposedFte < listing.estimatedFte;
  let fitScore = m.score - (overBudget ? 8 : 0) - (late ? 5 : 0);
  fitScore = Math.max(0, Math.min(100, Math.round(fitScore)));
  const experts = m.matched.filter((x) => x.level === "expert").map((x) => x.skill);
  const strengths = [
    experts.length ? `Expert-level skills in ${experts.slice(0, 4).join(", ")}.` : "",
    m.relevantWork.length ? `Has delivered related work: ${m.relevantWork.slice(0, 2).join("; ")}.` : "",
    !overBudget ? `Proposal fits the budget (${Math.round((interest.proposedCost / listing.budget) * 100)}% of it).` : "",
    m.capacityFit >= 1 && !m.startsLate ? `Has the capacity free at the requested start (${m.availableFte} FTE available).` : "",
  ].filter(Boolean);
  const mustMissing = m.missing.filter((x) => x.importance === "must").map((x) => x.need);
  const risks = [
    mustMissing.length ? `No listed experience with must-have ${mustMissing.join(", ")}; plan for ramp-up or a specialist.` : "",
    overBudget ? `Proposed cost is ${Math.round((interest.proposedCost / listing.budget - 1) * 100)}% over budget.` : "",
    late ? `Starts ${interest.proposedStart}, after the requested start of ${listing.timeline.startBy}.` : "",
    short ? `Proposes ${interest.proposedFte} FTE against an estimated ${listing.estimatedFte}.` : "",
    m.availableFte < interest.proposedFte ? `Only ${m.availableFte} FTE free in the window, less than proposed.` : "",
  ].filter(Boolean);
  const questions = [
    mustMissing.length ? `How will you cover ${mustMissing[0]} from day one?` : `Who on the team has led a delivery with ${m.matched[0]?.skill ?? "this stack"} in production?`,
    `What would you cut first if the scope had to fit in ${Math.max(1, interest.durationWeeks - 4)} weeks?`,
    overBudget ? "Which parts of the cost could be phased to fit the budget?" : "What are the main assumptions behind your estimate?",
  ];
  return {
    fitScore,
    verdict: verdictFor(fitScore),
    summary: `${team.name} covers ${Math.round(m.skillCoverage * 100)}% of the weighted technology needs${mustMissing.length ? `, missing must-have ${mustMissing.join(", ")}` : " including every must-have"}. ${m.relevantWork.length} past projects are relevant, and the proposal is ${overBudget ? "over" : "within"} budget. (Demo mode: assessment derived from the match, no model call.)`,
    strengths: strengths.length ? strengths : ["Clear proposal submitted."],
    risks,
    questionsForTeam: questions,
  };
}
