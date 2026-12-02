import { AlertTriangle, Bot, CheckCircle2, FileText, Globe, Info, Loader2, PlayCircle, ShieldAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import type { AgentEvent } from "../../shared/schemas";
import { cx } from "./ui";

const ICON: Record<AgentEvent["type"], { Icon: typeof Info; cls: string }> = {
  start: { Icon: PlayCircle, cls: "text-blue-500" },
  search: { Icon: Globe, cls: "text-sky-500" },
  fetch: { Icon: FileText, cls: "text-sky-500" },
  progress: { Icon: Loader2, cls: "text-slate-400" },
  validation: { Icon: ShieldAlert, cls: "text-honey-600" },
  done: { Icon: CheckCircle2, cls: "text-emerald-500" },
  error: { Icon: AlertTriangle, cls: "text-red-500" },
  info: { Icon: Info, cls: "text-slate-400" },
};

export function ActivityFeed({ events, running }: { events: AgentEvent[]; running: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);
  return (
    <aside className="flex h-full max-h-[70vh] flex-col xl:max-h-none rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Bot className="size-4 text-honey-600" /> Agent activity</h3>
        {running && <span className="flex items-center gap-1.5 text-xs text-blue-600"><span className="size-2 animate-pulse rounded-full bg-blue-500" /> live</span>}
      </header>
      <div ref={list} className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {events.length === 0 && <p className="text-xs text-slate-400">Agent steps, web searches and validation results appear here.</p>}
        {events.map((e, i) => {
          const { Icon, cls } = ICON[e.type];
          return (
            <div key={i} className="flex gap-2 text-xs leading-relaxed">
              <Icon className={cx("mt-0.5 size-3.5 shrink-0", cls)} />
              <div className="min-w-0">
                <span className="font-medium text-slate-700">{e.agent}</span>
                <span className="ml-1.5 text-[10px] text-slate-400">{new Date(e.ts).toLocaleTimeString()}</span>
                <p className={cx("break-words text-slate-500", e.type === "error" && "text-red-600")}>{e.message}</p>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
