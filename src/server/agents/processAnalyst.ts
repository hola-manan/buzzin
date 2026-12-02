import { ProcessAnalysis, type ChecklistItem } from "../../shared/schemas.js";
import { validateAnalysis } from "../../shared/validate.js";
import { runAgent, type Emit } from "../llm/runAgent.js";
import { mockAnalysis } from "../mock/fixtures.js";

const SYSTEM = `You are the Process Analyst agent in Buzzin, a system that turns business processes into technical architectures.

Your job: turn a business user's description of a process into a complete, unambiguous process definition that an architect can design against, by closing gaps against the organisation's checklist.

How to work:
1. Structure the process into actors (A1, A2, …) and ordered steps (S1, S2, …). Keep the business's intent and scope. Do not invent new business scope. Every step has exactly one responsible actor.
2. Assess every enabled checklist item:
   - "covered": the description already satisfies the criteria. Quote or paraphrase the evidence.
   - "resolved": you closed the gap yourself with a sensible, low-risk, industry-standard default (for example "bank details are confidential financial data"). Write the resolution, set isAssumption=true, and fold it into the steps.
   - "gap": only the business can decide (policy, thresholds, ownership, legal or commercial choices). Raise a question for it.
   - "not_applicable": explain why in evidence.
   Close as many gaps yourself as you safely can, and ask only what matters.
3. Questions must be specific, answerable in one or two sentences, and carry a suggestedAnswer whenever a reasonable default exists. Mark a question blocking only if an architect cannot safely design without the answer.
4. When business answers are supplied, incorporate them into the steps, rules and assessments, mark the items covered, and drop the answered questions. Keep the ids of actors, steps and unanswered questions stable between revisions. New steps get new ids; do not renumber.
5. readiness.verdict is "ready" only when no blocking questions remain. The score reflects how implementation-ready the process is.

Write in plain business language and choose no technology: that is another agent's job.
When done, call submit_process_analysis with the complete result. If it is rejected, fix every listed issue and resubmit.`;

export async function runProcessAnalyst(input: {
  processText: string;
  checklist: ChecklistItem[];
  previous: ProcessAnalysis | null;
  answers: Record<string, string>;
  feedback: string | null;
  emit: Emit;
}) {
  const enabled = input.checklist.filter((c) => c.enabled);
  const answered = input.previous
    ? input.previous.questions
        .filter((q) => input.answers[q.id]?.trim())
        .map((q) => ({ id: q.id, itemId: q.itemId, question: q.question, answer: input.answers[q.id] }))
    : [];

  const parts = [
    `<checklist>\n${JSON.stringify(enabled.map(({ enabled: _e, ...c }) => c), null, 2)}\n</checklist>`,
    `<process_description>\n${input.processText}\n</process_description>`,
  ];
  if (input.previous) parts.push(`<previous_analysis>\n${JSON.stringify(input.previous)}\n</previous_analysis>`);
  if (answered.length) parts.push(`<business_answers>\n${JSON.stringify(answered, null, 2)}\n</business_answers>`);
  if (input.feedback) parts.push(`<reviewer_feedback>\n${input.feedback}\n</reviewer_feedback>`);
  parts.push(
    input.previous
      ? "Revise the previous analysis using the business answers and feedback above, then submit the full updated analysis."
      : "Analyse the process against the checklist and submit the analysis.",
  );

  return runAgent({
    agent: "Process Analyst",
    system: SYSTEM,
    user: parts.join("\n\n"),
    schema: ProcessAnalysis,
    submitTool: {
      name: "submit_process_analysis",
      description: "Submit the complete structured process analysis. Validated against the checklist; errors are returned for correction.",
    },
    validate: (a) => validateAnalysis(a, input.checklist),
    effort: "high",
    emit: input.emit,
    mock: () => mockAnalysis(answered.length > 0),
  });
}
