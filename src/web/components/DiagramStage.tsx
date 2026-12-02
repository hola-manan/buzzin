import { ArrowRight, CheckCircle2, Lock, RefreshCw, ThumbsUp, X } from "lucide-react";
import { lazy, Suspense, useState } from "react";

const ArchitectureDiagram = lazy(() => import("../diagram/ArchitectureDiagram").then((m) => ({ default: m.ArchitectureDiagram })));
import { KIND_META } from "../diagram/kinds";
import { api } from "../api";
import { ChecksCard } from "./DesignStage";
import { RoleHint, RunningPanel, type StageProps } from "./ProjectPage";
import { Badge, Button, Card, Empty, ErrorBox, Textarea } from "./ui";

export function DiagramStage({ project, role, refresh, goTo }: StageProps) {
  const st = project.diagram;
  const design = project.design.design;
  const isArch = role === "architect";
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  if (project.design.status !== "approved" || !design) {
    return (
      <Empty icon={<Lock className="size-6" />} title="Waiting for the technical design">
        The diagram is generated once the Tech Architect approves the design in step 2.
        <div className="mt-3"><Button size="sm" onClick={() => goTo("design")}>Go to design</Button></div>
      </Empty>
    );
  }
  if (st.status === "running") {
    return <RunningPanel title="Diagram Architect is arranging the diagram">It is choosing zones, tier order and edge labels. Boxes and arrows are derived 1:1 from the approved design.</RunningPanel>;
  }

  const comp = selected ? design.components.find((c) => c.id === selected) : null;
  const actor = selected ? design.actors.find((a) => a.id === selected) : null;
  const name = (id: string) => design.components.find((c) => c.id === id)?.name ?? design.actors.find((a) => a.id === id)?.name ?? id;
  const links = selected ? design.integrations.filter((i) => i.from === selected || i.to === selected) : [];

  return (
    <div className="space-y-5">
      {error && <ErrorBox>{error}</ErrorBox>}
      {st.status === "error" && (
        <ErrorBox>
          <div className="flex items-center justify-between gap-3"><span>{st.error}</span>{isArch && <Button size="sm" variant="danger" onClick={() => act("run", () => api.run(project.id, "diagram"))}>Retry</Button>}</div>
        </ErrorBox>
      )}
      {st.graph && (
        <div className="relative h-[78vh]">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-slate-400">Loading diagram engine…</div>}>
            <ArchitectureDiagram graph={st.graph} selected={selected} onSelect={setSelected} fileName={`${project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-architecture`} />
          </Suspense>
          {(comp || actor) && (
            <div className="absolute bottom-3 left-3 z-10 w-[340px] max-w-[calc(100%-1.5rem)] rounded-xl border border-slate-200 bg-white/95 p-4 text-sm shadow-lg backdrop-blur">
              <button className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => setSelected(null)}><X className="size-4" /></button>
              <div className="pr-6 font-semibold text-slate-900">{comp?.name ?? actor?.name}</div>
              {comp && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge>{KIND_META[comp.kind].label}</Badge>
                  {comp.technology && <Badge tone="blue">{comp.technology.name} {comp.technology.version}</Badge>}
                </div>
              )}
              <p className="mt-2 text-xs text-slate-600">{comp?.responsibility ?? actor?.description}</p>
              {links.length > 0 && (
                <ul className="mt-2.5 max-h-40 space-y-1 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {links.map((i) => (
                    <li key={i.id} className="text-slate-600">
                      <span className="font-mono text-[10px] text-slate-400">{i.id}</span> {name(i.from)} <ArrowRight className="inline size-3 text-slate-400" /> {name(i.to)} · <span className="text-slate-500">{i.protocol}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {st.graph && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChecksCard checks={st.checks} title="Diagram correctness" />
          <Card title="Refine the diagram" subtitle="Boxes and arrows always mirror the approved design. Refinement changes zones, order and labels.">
            {isArch ? (
              <div className="space-y-3">
                <Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="e.g. Group by trust boundary: Internet / DMZ / Corporate network / Partners." />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button icon={<RefreshCw className="size-3.5" />} loading={busy === "run"} onClick={() => act("run", async () => (await api.run(project.id, "diagram", { feedback: feedback.trim() || null }), setFeedback("")))}>
                    {feedback.trim() ? "Re-arrange with feedback" : "Regenerate"}
                  </Button>
                  {st.status === "awaiting_review" && (
                    <Button variant="success" icon={<ThumbsUp className="size-4" />} loading={busy === "approve"} onClick={() => act("approve", () => api.approve(project.id, "diagram"))}>Approve diagram</Button>
                  )}
                </div>
                {st.status === "approved" && <p className="flex items-center gap-1.5 text-xs text-emerald-700"><CheckCircle2 className="size-3.5" /> Approved</p>}
              </div>
            ) : (
              <RoleHint role={role} need="architect" />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
