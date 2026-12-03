import { Check, ChevronRight, Download, FileSearch, Network, Store, Workflow } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentEvent, Config } from "../../shared/schemas";
import { api, type ProjectWithRun, type Role } from "../api";
import { ActivityFeed } from "./ActivityFeed";
import { DesignStage } from "./DesignStage";
import { DiagramStage } from "./DiagramStage";
import { ProcessStage } from "./ProcessStage";
import { Button, cx, ErrorBox, StatusPill } from "./ui";
import { Loader2 } from "lucide-react";

export type Stage = "process" | "design" | "diagram";
export interface StageProps {
  project: ProjectWithRun;
  config: Config;
  role: Role;
  refresh: () => Promise<void>;
  goTo: (s: Stage) => void;
}

const STAGES: { id: Stage; title: string; who: string; Icon: typeof Workflow }[] = [
  { id: "process", title: "Process & gaps", who: "Business", Icon: Workflow },
  { id: "design", title: "Technical design", who: "Tech Architect", Icon: FileSearch },
  { id: "diagram", title: "Architecture diagram", who: "Tech Architect", Icon: Network },
];

export function ProjectPage({ id, role }: { id: string; role: Role }) {
  const [project, setProject] = useState<ProjectWithRun | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const refetchTimer = useRef<number | undefined>(undefined);
  const [listingId, setListingId] = useState<string | null | undefined>(undefined); // undefined = still loading

  const refresh = useCallback(async () => {
    try {
      setProject(await api.project(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    refresh();
    api.config().then(setConfig).catch((e) => setError(e.message));
    api
      .listings()
      .then((ls) => setListingId(ls.find((l) => l.projectId === id && l.status !== "closed")?.id ?? null))
      .catch(() => setListingId(null));
    return api.events(id, (ev) => {
      setEvents((xs) => [...xs, ev]);
      if (["done", "error", "info"].includes(ev.type)) {
        clearTimeout(refetchTimer.current);
        refetchTimer.current = window.setTimeout(refresh, 300);
      }
    });
  }, [id, refresh]);

  // safety-net poll while agents are running
  useEffect(() => {
    if (!project?.running) return;
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [project?.running, refresh]);

  useEffect(() => {
    if (project && stage === null) {
      setStage(project.diagram.status !== "idle" ? "diagram" : project.design.status !== "idle" ? "design" : "process");
    }
  }, [project, stage]);

  if (error && !project) return <ErrorBox>{error}</ErrorBox>;
  if (!project || !config || !stage) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</div>;

  const props: StageProps = { project, config, role, refresh, goTo: setStage };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <a href="#/" className="text-xs text-slate-400 hover:text-slate-600">Projects</a>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{project.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {listingId ? (
            <a href={`#/market/${listingId}`}>
              <Button size="sm" icon={<Store className="size-3.5" />}>View marketplace listing</Button>
            </a>
          ) : (
            listingId === null &&
            role === "business" &&
            project.design.status === "approved" && (
              <a href={`#/market/new?project=${project.id}`}>
                <Button size="sm" variant="primary" icon={<Store className="size-3.5" />}>Post to marketplace</Button>
              </a>
            )
          )}
          <a href={`/api/projects/${project.id}/report.md`}>
            <Button size="sm" icon={<Download className="size-3.5" />}>Export report (.md)</Button>
          </a>
        </div>
      </div>

      <ol className="grid gap-2 md:grid-cols-3">
        {STAGES.map((s, i) => {
          const st = project[s.id].status;
          return (
            <li key={s.id}>
              <button
                onClick={() => setStage(s.id)}
                className={cx(
                  "flex w-full items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition",
                  stage === s.id ? "border-honey-400 ring-2 ring-honey-100" : "border-slate-200 hover:border-slate-300",
                )}
              >
                <span className={cx("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold", st === "approved" ? "bg-emerald-500 text-white" : stage === s.id ? "bg-honey-500 text-ink" : "bg-slate-100 text-slate-500")}>
                  {st === "approved" ? <Check className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><s.Icon className="size-3.5 text-slate-400" />{s.title}</span>
                  <span className="text-xs text-slate-400">{s.who}</span>
                </span>
                <StatusPill status={st} />
                {i < 2 && <ChevronRight className="hidden size-4 text-slate-300 md:block" />}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {stage === "process" && <ProcessStage {...props} />}
          {stage === "design" && <DesignStage {...props} />}
          {stage === "diagram" && <DiagramStage {...props} />}
        </div>
        <div className="xl:sticky xl:top-20 xl:h-[calc(100vh-7rem)]">
          <ActivityFeed events={events} running={project.running} />
        </div>
      </div>
    </div>
  );
}

export function RunningPanel({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-blue-100 bg-gradient-to-b from-blue-50/60 to-white px-6 py-16 text-center">
      <div className="relative mb-4">
        <div className="absolute inset-0 animate-ping rounded-full bg-blue-200 opacity-60" />
        <div className="relative rounded-full bg-blue-100 p-3 text-blue-600"><Loader2 className="size-6 animate-spin" /></div>
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>
    </div>
  );
}

export function RoleHint({ role, need }: { role: Role; need: Role }) {
  if (role === need) return null;
  return (
    <p className="text-xs text-slate-400">
      Switch to the <span className="font-medium text-slate-600">{need === "business" ? "Business" : "Tech Architect"}</span> role to act on this stage.
    </p>
  );
}
