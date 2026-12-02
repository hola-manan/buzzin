import { AlertCircle, ArrowRight, CheckCircle2, CircleDashed, Lightbulb, MessageSquareText, Pencil, RefreshCw, Sparkles, ThumbsUp, User, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ProcessAnalysis } from "../../shared/schemas";
import { api } from "../api";
import { RoleHint, RunningPanel, type StageProps } from "./ProjectPage";
import { Badge, Button, Card, cx, ErrorBox, Textarea, type Tone } from "./ui";

const STATUS: Record<ProcessAnalysis["checklist"][number]["status"], { label: string; tone: Tone; Icon: typeof CheckCircle2 }> = {
  covered: { label: "Covered", tone: "green", Icon: CheckCircle2 },
  resolved: { label: "Closed by agent", tone: "blue", Icon: Sparkles },
  gap: { label: "Needs input", tone: "amber", Icon: AlertCircle },
  not_applicable: { label: "N/A", tone: "slate", Icon: CircleDashed },
};

export function ProcessStage({ project, config, role, refresh, goTo }: StageProps) {
  const st = project.process;
  const a = st.analysis;
  const isBiz = role === "business";
  const [answers, setAnswers] = useState<Record<string, string>>(project.answers);
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(project.processText);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => setAnswers(project.answers), [project.answers]);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const itemTitle = (id: string) => config.checklist.find((c) => c.id === id)?.title ?? id;
  const answeredCount = a?.questions.filter((q) => answers[q.id]?.trim()).length ?? 0;
  const blockingOpen = a?.questions.filter((q) => q.blocking).length ?? 0;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of a?.checklist ?? []) c[x.status] = (c[x.status] ?? 0) + 1;
    return c;
  }, [a]);

  if (st.status === "running" && !a) {
    return (
      <RunningPanel title="Process Analyst is reviewing your process">
        Checking it against {config.checklist.filter((c) => c.enabled).length} checklist items, structuring steps and actors, and closing every gap it safely can.
      </RunningPanel>
    );
  }

  return (
    <div className="space-y-5">
      {st.status === "error" && (
        <ErrorBox>
          <div className="flex items-center justify-between gap-3">
            <span>{st.error}</span>
            <Button size="sm" variant="danger" icon={<RefreshCw className="size-3.5" />} onClick={() => act("rerun", () => api.run(project.id, "process"))}>Retry</Button>
          </div>
        </ErrorBox>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {st.status === "idle" && !a && (
        <Card title="Ready to analyse">
          <Button variant="primary" loading={busy === "rerun"} onClick={() => act("rerun", () => api.run(project.id, "process"))}>Run Process Analyst</Button>
        </Card>
      )}

      {a && (
        <>
          {/* readiness + summary */}
          <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
            <Card>
              <div className="flex items-center gap-4">
                <ScoreRing score={a.readiness.score} />
                <div>
                  <Badge tone={a.readiness.verdict === "ready" ? "green" : "amber"}>{a.readiness.verdict === "ready" ? "Ready for design" : "Needs input"}</Badge>
                  <p className="mt-1.5 text-xs text-slate-500">Revision {st.revision}</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-500">{a.readiness.rationale}</p>
            </Card>
            <Card title={a.process.name} subtitle={`Owner: ${a.process.owner ?? "not yet defined"}`}>
              <p className="text-sm leading-relaxed text-slate-700">{a.summary}</p>
              <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-2.5"><span className="font-medium text-slate-500">Trigger · </span>{a.process.trigger}</div>
                <div className="rounded-lg bg-slate-50 p-2.5"><span className="font-medium text-slate-500">Outcome · </span>{a.process.outcome}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) =>
                  counts[k] ? <Badge key={k} tone={STATUS[k].tone}>{counts[k]} {STATUS[k].label.toLowerCase()}</Badge> : null,
                )}
              </div>
            </Card>
          </div>

          {/* questions */}
          {a.questions.length > 0 && (
            <Card
              title={<span className="flex items-center gap-2"><MessageSquareText className="size-4 text-honey-600" /> Questions for the business</span>}
              subtitle={`${a.questions.length} open · ${blockingOpen} blocking · the agent closed everything else itself`}
            >
              <div className="space-y-4">
                {a.questions.map((q) => (
                  <div key={q.id} className={cx("rounded-lg border p-4", q.blocking ? "border-honey-200 bg-honey-50/40" : "border-slate-200")}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge>{q.id}</Badge>
                      {q.blocking && <Badge tone="amber">Blocking</Badge>}
                      <span className="text-xs text-slate-500">{itemTitle(q.itemId)}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-slate-900">{q.question}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{q.why}</p>
                    <Textarea
                      rows={2}
                      className="mt-2.5"
                      disabled={!isBiz || st.status === "running"}
                      placeholder={isBiz ? "Your answer…" : "Answered by the business user"}
                      value={answers[q.id] ?? ""}
                      onChange={(e) => setAnswers((x) => ({ ...x, [q.id]: e.target.value }))}
                      onBlur={() => isBiz && api.saveAnswers(project.id, { [q.id]: answers[q.id] ?? "" }).catch(() => {})}
                    />
                    {q.suggestedAnswer && isBiz && (
                      <button
                        className="mt-1.5 flex items-start gap-1 text-left text-xs text-honey-700 hover:underline"
                        onClick={() => setAnswers((x) => ({ ...x, [q.id]: q.suggestedAnswer! }))}
                      >
                        <Lightbulb className="mt-0.5 size-3 shrink-0" /> Use suggestion: {q.suggestedAnswer}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <RoleHint role={role} need="business" />
                {isBiz && (
                  <Button
                    variant="primary"
                    className="ml-auto"
                    icon={<RefreshCw className="size-3.5" />}
                    loading={busy === "answers"}
                    disabled={answeredCount === 0 || st.status === "running"}
                    onClick={() => act("answers", async () => {
                      await api.saveAnswers(project.id, answers);
                      await api.run(project.id, "process");
                    })}
                  >
                    Submit {answeredCount} answer{answeredCount === 1 ? "" : "s"} & re-analyse
                  </Button>
                )}
              </div>
            </Card>
          )}

          {st.status === "running" && <RunningPanel title="Process Analyst is revising the analysis">Incorporating answers and feedback.</RunningPanel>}

          {/* approval */}
          {st.status === "awaiting_review" && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Approve the process</h3>
                  <p className="text-xs text-slate-500">
                    {blockingOpen
                      ? `Answer the ${blockingOpen} blocking question(s) first.`
                      : a.questions.length
                        ? `${a.questions.length} non-blocking question(s) stay open; the agent's assumptions will be used.`
                        : "Every checklist item is covered or closed. Approving hands the process to the Tech Architect."}
                  </p>
                </div>
                {isBiz ? (
                  <Button variant="success" icon={<ThumbsUp className="size-4" />} disabled={blockingOpen > 0} loading={busy === "approve"} onClick={() => act("approve", () => api.approve(project.id, "process"))}>
                    Approve process
                  </Button>
                ) : (
                  <RoleHint role={role} need="business" />
                )}
              </div>
            </Card>
          )}
          {st.status === "approved" && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
              <span className="flex items-center gap-2"><CheckCircle2 className="size-4" /> Approved by the business. Handed to the Tech Architect.</span>
              <Button size="sm" onClick={() => goTo("design")} icon={<ArrowRight className="size-3.5" />}>Technical design</Button>
            </div>
          )}

          {/* process map */}
          <Card title="Process map" subtitle={`${a.process.steps.length} steps · ${a.process.actors.length} actors`}>
            <div className="mb-4 flex flex-wrap gap-1.5">
              {a.process.actors.map((x) => (
                <span key={x.id} title={x.responsibilities} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                  {x.type === "human" ? <User className="size-3 text-slate-500" /> : x.type === "external" ? <Users className="size-3 text-violet-500" /> : <CircleDashed className="size-3 text-blue-500" />}
                  <span className="font-mono text-[10px] text-slate-400">{x.id}</span> {x.name}
                </span>
              ))}
            </div>
            <ol className="relative space-y-3 border-l-2 border-slate-100 pl-6">
              {a.process.steps.map((s) => {
                const actor = a.process.actors.find((x) => x.id === s.actorId);
                return (
                  <li key={s.id} className="relative">
                    <span className="absolute -left-[33px] top-2 flex size-4 items-center justify-center rounded-full border-2 border-honey-400 bg-white" />
                    <div className="rounded-lg border border-slate-200 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-400">{s.id}</span>
                        <span className="text-sm font-semibold text-slate-900">{s.name}</span>
                        <Badge tone="violet">{actor?.name ?? s.actorId}</Badge>
                        {s.sla && <Badge>SLA {s.sla}</Badge>}
                        {s.automationCandidate && <Badge tone="blue">Automatable</Badge>}
                      </div>
                      <p className="mt-1.5 text-sm text-slate-600">{s.description}</p>
                      {(s.inputs.length > 0 || s.outputs.length > 0) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          {s.inputs.map((x) => <span key={x} className="rounded bg-slate-100 px-1.5 py-0.5">{x}</span>)}
                          <ArrowRight className="size-3 text-slate-300" />
                          {s.outputs.map((x) => <span key={x} className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{x}</span>)}
                        </div>
                      )}
                      {(s.businessRules.length > 0 || s.exceptions.length > 0) && (
                        <div className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
                          {s.businessRules.length > 0 && (
                            <div><div className="mb-0.5 font-medium text-slate-500">Rules</div><ul className="list-disc space-y-0.5 pl-4 text-slate-600">{s.businessRules.map((r) => <li key={r}>{r}</li>)}</ul></div>
                          )}
                          {s.exceptions.length > 0 && (
                            <div><div className="mb-0.5 font-medium text-slate-500">Exceptions</div><ul className="list-disc space-y-0.5 pl-4 text-slate-600">{s.exceptions.map((r) => <li key={r}>{r}</li>)}</ul></div>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          {/* checklist */}
          <Card
            title="Checklist assessment"
            subtitle="How the process measures up against the organisation's checklist"
            actions={
              <select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs">
                <option value="all">All ({a.checklist.length})</option>
                {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => counts[k] ? <option key={k} value={k}>{STATUS[k].label} ({counts[k]})</option> : null)}
              </select>
            }
            bodyClassName="p-0"
          >
            <div className="divide-y divide-slate-100">
              {a.checklist.filter((c) => filter === "all" || c.status === filter).map((c) => {
                const m = STATUS[c.status];
                const item = config.checklist.find((x) => x.id === c.itemId);
                return (
                  <div key={c.itemId} className="grid gap-3 px-5 py-3 sm:grid-cols-[220px_1fr]">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900"><m.Icon className={cx("size-4", { green: "text-emerald-500", blue: "text-blue-500", amber: "text-honey-600", slate: "text-slate-400" }[m.tone as "green"])} />{item?.title ?? c.itemId}</div>
                      <div className="mt-1 flex gap-1 pl-5">
                        <Badge tone={m.tone}>{m.label}</Badge>
                        {item && <Badge>{item.severity}</Badge>}
                        {c.isAssumption && <Badge tone="violet">assumption</Badge>}
                      </div>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p className="text-slate-600">{c.evidence}</p>
                      {c.gap && <p className="text-xs text-honey-700"><span className="font-medium">Gap:</span> {c.gap}</p>}
                      {c.resolution && <p className="text-xs text-blue-700"><span className="font-medium">Resolution:</span> {c.resolution}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {a.assumptions.length > 0 && (
            <Card title="Assumptions">
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{a.assumptions.map((x) => <li key={x}>{x}</li>)}</ul>
            </Card>
          )}
        </>
      )}

      {/* original description + feedback */}
      <Card
        title="Original process description"
        actions={isBiz && !editing && st.status !== "running" ? <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>Edit</Button> : null}
      >
        {editing ? (
          <div className="space-y-2">
            <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => (setEditing(false), setText(project.processText))}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy === "edit"}
                onClick={() => act("edit", async () => {
                  await api.patchProject(project.id, { processText: text });
                  setEditing(false);
                  await api.run(project.id, "process", { feedback: "The process description was edited by the business; re-check everything against it." });
                })}
              >
                Save & re-analyse
              </Button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap text-sm text-slate-600">{project.processText}</p>
        )}
        {a && isBiz && st.status !== "running" && !editing && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <label className="text-xs font-medium text-slate-500">Anything the analyst got wrong?</label>
            <div className="mt-1.5 flex gap-2">
              <Textarea rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="e.g. Finance, not Procurement, owns the vendor creation step." />
              <Button className="self-end" loading={busy === "fb"} disabled={!feedback.trim()} onClick={() => act("fb", async () => (await api.run(project.id, "process", { feedback }), setFeedback("")))}>
                Revise
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score));
  const color = v >= 80 ? "#10b981" : v >= 60 ? "#f59e0b" : "#ef4444";
  return (
    <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
      <circle cx="32" cy="32" r={r} fill="none" stroke="#f1f5f9" strokeWidth="7" />
      <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
      <text x="32" y="37" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a" transform="rotate(90 32 32)">{Math.round(v)}</text>
    </svg>
  );
}
