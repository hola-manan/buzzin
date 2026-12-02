import { AlertTriangle, ArrowRight, CheckCircle2, ExternalLink, FileSearch, Globe, Lock, RefreshCw, ShieldCheck, ThumbsUp, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { Check, StoredTechProfile, TechnicalDesign } from "../../shared/schemas";
import { KIND_META } from "../diagram/kinds";
import { api } from "../api";
import { RoleHint, RunningPanel, type StageProps } from "./ProjectPage";
import { Badge, Button, Card, cx, Empty, ErrorBox, Tabs, Textarea, type Tone } from "./ui";

type Tab = "components" | "integrations" | "data" | "decisions" | "trace" | "risks" | "research";

export function DesignStage({ project, config, role, refresh, goTo }: StageProps) {
  const st = project.design;
  const d = st.design;
  const isArch = role === "architect";
  const [tab, setTab] = useState<Tab>("components");
  const [feedback, setFeedback] = useState("");
  const [refreshResearch, setRefreshResearch] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<StoredTechProfile[]>([]);

  useEffect(() => {
    api.profiles().then(setProfiles).catch(() => {});
  }, [st.status]);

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

  if (project.process.status !== "approved") {
    return (
      <Empty icon={<Lock className="size-6" />} title="Waiting for the business process">
        The technical design starts once the business user approves the process in step 1.
        <div className="mt-3"><Button size="sm" onClick={() => goTo("process")}>Go to process</Button></div>
      </Empty>
    );
  }

  const enabledTech = config.catalog.filter((c) => c.enabled);
  if (st.status === "running") {
    return (
      <RunningPanel title="Agents are designing the solution">
        Tech Researchers are reading up on {enabledTech.length} approved technologies in parallel (cached per version). Then the Solution Architect drafts the design, and the Design Reviewer challenges it before you see it.
      </RunningPanel>
    );
  }

  const runBtn = (label: string, fb: string | null) => (
    <Button
      variant="primary"
      icon={<RefreshCw className="size-3.5" />}
      loading={busy === "run"}
      onClick={() => act("run", async () => (await api.run(project.id, "design", { feedback: fb, refreshResearch }), setFeedback("")))}
    >
      {label}
    </Button>
  );

  return (
    <div className="space-y-5">
      {error && <ErrorBox>{error}</ErrorBox>}
      {st.status === "error" && <ErrorBox>{st.error}</ErrorBox>}

      {!d && (
        <Card title="Generate the technical design" subtitle="Scoped to the organisation's approved technology catalog">
          <div className="flex flex-wrap gap-1.5">
            {enabledTech.map((t) => <Badge key={t.id}>{t.name} <span className="font-mono text-slate-500">{t.version}</span></Badge>)}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {isArch ? runBtn("Research & design", null) : <RoleHint role={role} need="architect" />}
            {isArch && (
              <label className="flex items-center gap-2 text-xs text-slate-500">
                <input type="checkbox" className="accent-amber-500" checked={refreshResearch} onChange={(e) => setRefreshResearch(e.target.checked)} /> Re-research technologies (ignore cache)
              </label>
            )}
          </div>
        </Card>
      )}

      {d && (
        <>
          <Card title={d.architectureStyle} subtitle={`Revision ${st.revision} · ${d.components.length} components · ${d.integrations.length} integrations`}>
            <p className="text-sm leading-relaxed text-slate-700">{d.overview}</p>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {st.review && (
              <Card title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-violet-600" /> Design Reviewer agent</span>} subtitle={st.review.summary}>
                <div className="mb-3"><Badge tone={st.review.verdict === "approve" ? "green" : "amber"}>{st.review.verdict === "approve" ? "Recommends approval" : "Requests changes"}</Badge></div>
                <ul className="space-y-2">
                  {st.review.findings.map((f, i) => (
                    <li key={i} className="text-xs">
                      <div className="flex items-center gap-1.5"><Badge tone={f.severity === "blocking" ? "red" : f.severity === "major" ? "amber" : "slate"}>{f.severity}</Badge><span className="font-medium text-slate-700">{f.area}</span></div>
                      <p className="mt-0.5 text-slate-600">{f.finding}</p>
                      <p className="text-slate-500">→ {f.recommendation}</p>
                    </li>
                  ))}
                  {st.review.findings.length === 0 && <li className="text-xs text-slate-500">No findings.</li>}
                </ul>
              </Card>
            )}
            <ChecksCard checks={st.checks} title="Automated consistency checks" />
          </div>

          <Card bodyClassName="p-0">
            <div className="px-3 pt-1">
              <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { id: "components", label: "Components", count: d.components.length },
                  { id: "integrations", label: "Integrations", count: d.integrations.length },
                  { id: "data", label: "Data & NFRs", count: d.dataModel.length + d.nfrs.length },
                  { id: "decisions", label: "Decisions", count: d.decisions.length },
                  { id: "trace", label: "Traceability", count: d.traceability.length },
                  { id: "risks", label: "Risks & gaps", count: d.risks.length + d.techGaps.length },
                  { id: "research", label: "Research", count: st.catalogIds.length },
                ]}
              />
            </div>
            <div className="scroll-thin overflow-x-auto p-5">
              {tab === "components" && <ComponentsTable d={d} />}
              {tab === "integrations" && <IntegrationsTable d={d} />}
              {tab === "data" && <DataTab d={d} />}
              {tab === "decisions" && <DecisionsTab d={d} />}
              {tab === "trace" && <TraceTab d={d} project={project} />}
              {tab === "risks" && <RisksTab d={d} />}
              {tab === "research" && <ResearchTab profiles={profiles.filter((p) => st.catalogIds.includes(p.catalogId) && config.catalog.some((c) => c.id === p.catalogId && c.version === p.version))} />}
            </div>
          </Card>

          {st.status === "awaiting_review" && (
            <Card title="Architect review" subtitle="Ask for changes, or approve to generate the architecture diagram">
              {isArch ? (
                <div className="space-y-3">
                  <Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="e.g. Use Redis for idempotency keys, and move notifications into the Onboarding Service." />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-slate-500">
                      <input type="checkbox" className="accent-amber-500" checked={refreshResearch} onChange={(e) => setRefreshResearch(e.target.checked)} /> Re-research technologies
                    </label>
                    <div className="flex gap-2">
                      {runBtn(feedback.trim() ? "Revise with feedback" : "Regenerate", feedback.trim() || null)}
                      <Button variant="success" icon={<ThumbsUp className="size-4" />} loading={busy === "approve"} onClick={() => act("approve", async () => (await api.approve(project.id, "design"), goTo("diagram")))}>
                        Approve & draw diagram
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <RoleHint role={role} need="architect" />
              )}
            </Card>
          )}
          {st.status === "approved" && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
              <span className="flex items-center gap-2"><CheckCircle2 className="size-4" /> Design approved by the Tech Architect.</span>
              <Button size="sm" onClick={() => goTo("diagram")} icon={<ArrowRight className="size-3.5" />}>Architecture diagram</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ChecksCard({ checks, title }: { checks: Check[]; title: string }) {
  const passed = checks.filter((c) => c.passed).length;
  return (
    <Card title={<span className="flex items-center gap-2"><CheckCircle2 className="size-4 text-emerald-600" /> {title}</span>} subtitle={`${passed}/${checks.length} passed · deterministic, not AI-judged`}>
      <ul className="space-y-2">
        {checks.map((c) => (
          <li key={c.name} className="flex gap-2 text-xs">
            {c.passed ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-red-500" />}
            <div><span className="font-medium text-slate-700">{c.name}</span><p className="text-slate-500">{c.detail}</p></div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const th = "px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-slate-500";
const td = "px-3 py-2.5 align-top";

function KindBadge({ kind }: { kind: keyof typeof KIND_META }) {
  const m = KIND_META[kind];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium" style={{ background: `${m.color}14`, color: m.color }}>
      <m.Icon className="size-3" /> {m.label}
    </span>
  );
}

function ComponentsTable({ d }: { d: TechnicalDesign }) {
  return (
    <table className="w-full min-w-[760px] text-sm">
      <thead className="border-b border-slate-200"><tr><th className={th}>Component</th><th className={th}>Kind</th><th className={th}>Technology</th><th className={th}>Responsibility</th><th className={th}>Steps</th></tr></thead>
      <tbody className="divide-y divide-slate-100">
        {d.components.map((c) => (
          <tr key={c.id}>
            <td className={td}><div className="font-medium text-slate-900">{c.name}</div><div className="font-mono text-[11px] text-slate-400">{c.id}</div></td>
            <td className={td}><KindBadge kind={c.kind} /></td>
            <td className={td}>
              {c.technology ? <span className="whitespace-nowrap">{c.technology.name} <span className="font-mono text-xs text-slate-500">{c.technology.version}</span></span> : c.kind === "external" ? <span className="text-slate-400">External</span> : <Badge tone="red">Tech gap</Badge>}
            </td>
            <td className={cx(td, "text-slate-600")}>{c.responsibility}<div className="mt-0.5 text-xs text-slate-400">Scaling: {c.scaling}</div></td>
            <td className={td}><div className="flex flex-wrap gap-1">{c.processSteps.map((s) => <Badge key={s}>{s}</Badge>)}</div></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function IntegrationsTable({ d }: { d: TechnicalDesign }) {
  const name = (id: string) => d.components.find((c) => c.id === id)?.name ?? d.actors.find((a) => a.id === id)?.name ?? id;
  return (
    <table className="w-full min-w-[820px] text-sm">
      <thead className="border-b border-slate-200"><tr><th className={th}>Id</th><th className={th}>From → To</th><th className={th}>Protocol</th><th className={th}>Purpose & data</th><th className={th}>Security</th></tr></thead>
      <tbody className="divide-y divide-slate-100">
        {d.integrations.map((i) => (
          <tr key={i.id}>
            <td className={cx(td, "font-mono text-xs text-slate-400")}>{i.id}</td>
            <td className={td}><span className="font-medium text-slate-800">{name(i.from)}</span> <ArrowRight className="inline size-3 text-slate-400" /> <span className="font-medium text-slate-800">{name(i.to)}</span></td>
            <td className={td}><div className="whitespace-nowrap">{i.protocol}</div><Badge tone={i.style === "async" ? "amber" : "slate"}>{i.style}</Badge></td>
            <td className={cx(td, "text-slate-600")}>{i.purpose}<div className="text-xs text-slate-400">{i.data}</div></td>
            <td className={cx(td, "text-xs text-slate-500")}>{i.security}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const CLASS_TONE: Record<string, Tone> = { public: "slate", internal: "blue", confidential: "amber", pii: "red" };
function DataTab({ d }: { d: TechnicalDesign }) {
  return (
    <div className="space-y-6">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-slate-200"><tr><th className={th}>Entity</th><th className={th}>Store</th><th className={th}>Owner</th><th className={th}>Classification</th><th className={th}>Retention</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {d.dataModel.map((e) => (
            <tr key={e.entity}>
              <td className={cx(td, "font-medium")}>{e.entity}</td>
              <td className={cx(td, "font-mono text-xs")}>{e.storeComponentId}</td>
              <td className={cx(td, "font-mono text-xs")}>{e.ownerComponentId}</td>
              <td className={td}><Badge tone={CLASS_TONE[e.classification]}>{e.classification}</Badge></td>
              <td className={cx(td, "text-xs text-slate-500")}>{e.retention}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid gap-3 md:grid-cols-2">
        {d.nfrs.map((n, i) => (
          <div key={i} className="rounded-lg border border-slate-200 p-3">
            <Badge tone="violet">{n.category.replace(/_/g, " ")}</Badge>
            <p className="mt-1.5 text-sm font-medium text-slate-800">{n.requirement}</p>
            <p className="mt-0.5 text-xs text-slate-600">{n.approach}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">{n.componentIds.map((c) => <span key={c} className="font-mono text-[10px] text-slate-400">{c}</span>)}</div>
          </div>
        ))}
      </div>
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <div className="font-medium text-slate-800">Deployment</div>
        <p className="mt-0.5 text-slate-600">{d.deployment.topology}</p>
        <div className="mt-1.5 flex flex-wrap gap-1">{d.deployment.environments.map((e) => <Badge key={e}>{e}</Badge>)}</div>
        <ul className="mt-2 list-disc pl-5 text-xs text-slate-500">{d.deployment.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </div>
    </div>
  );
}

function DecisionsTab({ d }: { d: TechnicalDesign }) {
  return (
    <div className="space-y-3">
      {d.decisions.map((x) => (
        <div key={x.id} className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-center gap-2"><Badge>{x.id}</Badge><span className="text-sm font-semibold text-slate-900">{x.title}</span></div>
          <p className="mt-2 text-sm text-slate-700">{x.decision}</p>
          <p className="mt-1 text-xs text-slate-500"><span className="font-medium">Why:</span> {x.rationale}</p>
          {x.alternatives.length > 0 && <p className="mt-1 text-xs text-slate-500"><span className="font-medium">Rejected:</span> {x.alternatives.join(" · ")}</p>}
          {x.sources.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {x.sources.map((s) => <a key={s} href={s} target="_blank" rel="noreferrer" className="inline-flex max-w-xs items-center gap-1 truncate text-xs text-honey-700 hover:underline"><Globe className="size-3 shrink-0" />{s.replace(/^https?:\/\//, "")}</a>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function TraceTab({ d, project }: { d: TechnicalDesign; project: StageProps["project"] }) {
  const steps = project.process.analysis?.process.steps ?? [];
  return (
    <table className="w-full min-w-[640px] text-sm">
      <thead className="border-b border-slate-200"><tr><th className={th}>Process step</th><th className={th}>Implemented by</th><th className={th}>Integrations</th></tr></thead>
      <tbody className="divide-y divide-slate-100">
        {steps.map((s) => {
          const t = d.traceability.find((x) => x.stepId === s.id);
          return (
            <tr key={s.id}>
              <td className={td}><span className="font-mono text-xs text-slate-400">{s.id}</span> <span className="font-medium">{s.name}</span>{t?.notes && <div className="text-xs text-slate-400">{t.notes}</div>}</td>
              <td className={td}><div className="flex flex-wrap gap-1">{t?.componentIds.map((c) => <Badge key={c} tone="blue">{d.components.find((x) => x.id === c)?.name ?? c}</Badge>) ?? <Badge tone="red">Not traced</Badge>}</div></td>
              <td className={td}><div className="flex flex-wrap gap-1">{t?.integrationIds.map((i) => <Badge key={i}>{i}</Badge>)}</div></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RisksTab({ d }: { d: TechnicalDesign }) {
  return (
    <div className="space-y-5">
      {d.techGaps.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-red-700"><AlertTriangle className="size-4" /> Technology gaps (not covered by the catalog)</h4>
          {d.techGaps.map((g, i) => (
            <div key={i} className="rounded-lg border border-red-200 bg-red-50/50 p-3 text-sm">
              <div className="font-medium text-slate-900">{g.need}</div>
              <p className="text-xs text-slate-600">{g.reason}</p>
              <p className="mt-1 text-xs text-slate-500"><span className="font-medium">Suggestion:</span> {g.suggestion}</p>
            </div>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {d.risks.map((r, i) => (
          <li key={i} className="flex gap-3 rounded-lg border border-slate-200 p-3 text-sm">
            <Badge tone={r.impact === "high" ? "red" : r.impact === "medium" ? "amber" : "slate"}>{r.impact}</Badge>
            <div><div className="text-slate-800">{r.risk}</div><div className="text-xs text-slate-500">Mitigation: {r.mitigation}</div></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResearchTab({ profiles }: { profiles: StoredTechProfile[] }) {
  if (!profiles.length) return <p className="text-sm text-slate-500">No research profiles cached.</p>;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {profiles.map((p) => (
        <div key={p.catalogId} className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><FileSearch className="size-4 text-slate-400" />{p.name} <span className="font-mono text-xs text-slate-500">{p.version}</span></div>
              <div className="text-xs text-slate-500">{p.category}</div>
            </div>
            <Badge tone={p.versionStatus.support === "supported" ? "green" : p.versionStatus.support === "end_of_life" ? "red" : p.versionStatus.support === "preview" ? "amber" : "slate"}>
              {p.versionStatus.support.replace(/_/g, " ")}{p.versionStatus.eolDate ? ` · EOL ${p.versionStatus.eolDate}` : ""}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-slate-600">{p.summary}</p>
          {p.capabilities.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-600">{p.capabilities.slice(0, 5).map((c) => <li key={c}>{c}</li>)}</ul>}
          {p.interfaces.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{p.interfaces.slice(0, 8).map((x) => <Badge key={x}>{x}</Badge>)}</div>}
          {p.constraints.length > 0 && <p className="mt-2 text-xs text-honey-700"><span className="font-medium">Constraints:</span> {p.constraints.slice(0, 3).join(" · ")}</p>}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2">
            {p.sources.slice(0, 4).map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="inline-flex max-w-[240px] items-center gap-1 truncate text-[11px] text-honey-700 hover:underline"><ExternalLink className="size-3 shrink-0" />{s.title}</a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
