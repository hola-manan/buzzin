import { Briefcase, FolderKanban, Plus, Settings, Trash2, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type ProjectSummary, type Role } from "./api";
import { ProjectPage } from "./components/ProjectPage";
import { SettingsPage } from "./components/SettingsPage";
import { Badge, Button, Card, cx, Empty, ErrorBox, Input, Logo, StatusPill, Textarea } from "./components/ui";

type Route = { page: "projects" } | { page: "project"; id: string } | { page: "settings" };
const parse = (): Route => {
  const h = location.hash.replace(/^#\/?/, "");
  if (h.startsWith("p/")) return { page: "project", id: h.slice(2) };
  if (h === "settings") return { page: "settings" };
  return { page: "projects" };
};
export const navigate = (hash: string) => void (location.hash = hash);

export function App() {
  const [route, setRoute] = useState<Route>(parse);
  const [role, setRole] = useState<Role>(() => {
    try {
      return (localStorage.getItem("buzzin.role") as Role) || "business";
    } catch {
      return "business";
    }
  });
  const [meta, setMeta] = useState<{ mock: boolean; model: string } | null>(null);

  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    api.meta().then(setMeta).catch(() => {});
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("buzzin.role", role);
    } catch {}
  }, [role]);

  return (
    <div className="flex h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-6 px-5">
          <a href="#/" className="flex items-center gap-2">
            <Logo />
            <span className="text-[17px] font-bold tracking-tight text-ink">Buzzin</span>
          </a>
          <nav className="flex gap-1 text-sm">
            <a href="#/" className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5", route.page !== "settings" ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}>
              <FolderKanban className="size-4" /> Projects
            </a>
            <a href="#/settings" className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5", route.page === "settings" ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}>
              <Settings className="size-4" /> Settings
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {meta?.mock && <Badge tone="violet">Demo mode · no model calls</Badge>}
            {meta && !meta.mock && <span className="hidden font-mono text-[11px] text-slate-400 md:inline">{meta.model}</span>}
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="radiogroup" aria-label="Role">
              {(
                [
                  ["business", "Business", Briefcase],
                  ["architect", "Tech Architect", Wrench],
                ] as const
              ).map(([r, label, Icon]) => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={role === r}
                  onClick={() => setRole(r)}
                  className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition", role === r ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
                >
                  <Icon className="size-3.5" /> {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-5 py-6">
        {route.page === "projects" && <ProjectsPage />}
        {route.page === "project" && <ProjectPage key={route.id} id={route.id} role={role} />}
        {route.page === "settings" && <SettingsPage role={role} />}
      </main>
    </div>
  );
}

function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => api.projects().then(setProjects).catch((e) => setError(e.message));
  useEffect(() => void load(), []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.createProject(name, text);
      await api.run(p.id, "process");
      navigate(`/p/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const sample = async () => {
    const s = await api.sample();
    setName(s.name);
    setText(s.text);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Projects</h1>
          <p className="mt-1 text-sm text-slate-500">From business process → closed gaps → technical design → architecture diagram.</p>
        </div>
        {!creating && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New project</Button>}
      </div>

      {creating && (
        <Card title="Describe the business process" subtitle="Plain language is fine. The Process Analyst agent will structure it and find the gaps." actions={<Button size="sm" variant="ghost" onClick={sample}>Load sample</Button>}>
          <div className="space-y-3">
            <Input placeholder="Project name, e.g. Supplier onboarding" value={name} onChange={(e) => setName(e.target.value)} />
            <Textarea rows={12} placeholder="Who starts it, what happens step by step, who does what, which systems are involved…" value={text} onChange={(e) => setText(e.target.value)} />
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!name.trim() || text.trim().length < 20} onClick={create}>Create & analyse</Button>
            </div>
          </div>
        </Card>
      )}

      {projects && projects.length === 0 && !creating && (
        <Empty icon={<FolderKanban className="size-6" />} title="No projects yet">
          Create one from a business process, or use the bundled sample to see the full flow.
        </Empty>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {projects?.map((p) => (
          <a key={p.id} href={`#/p/${p.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-honey-400 hover:shadow">
            <div className="flex items-start justify-between">
              <h3 className="font-semibold text-slate-900 group-hover:text-honey-700">{p.name}</h3>
              <button
                className="rounded p-1 text-slate-300 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                title="Delete project"
                onClick={async (e) => {
                  e.preventDefault();
                  if (confirm(`Delete "${p.name}"?`)) {
                    await api.deleteProject(p.id).catch((err) => alert(err.message));
                    load();
                  }
                }}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">Updated {new Date(p.updatedAt).toLocaleString()}</p>
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">Process <StatusPill status={p.stages.process} /></span>
              <span className="flex items-center gap-1.5">Design <StatusPill status={p.stages.design} /></span>
              <span className="flex items-center gap-1.5">Diagram <StatusPill status={p.stages.diagram} /></span>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
