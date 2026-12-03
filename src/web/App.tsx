import { Briefcase, FolderKanban, Plus, Settings, Store, Trash2, Users, Wrench } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, type ProjectSummary, type Role, type TeamSummary } from "./api";
import { ProjectPage } from "./components/ProjectPage";
import { SettingsPage } from "./components/SettingsPage";
import { Badge, Button, Card, cx, Empty, ErrorBox, Input, Logo, StatusPill, Textarea } from "./components/ui";
import { ListingPage } from "./market/ListingPage";
import { MarketplacePage } from "./market/MarketplacePage";

// Editors pull in the Zod schemas for client-side validation; load them on demand.
const ListingEditor = lazy(() => import("./market/ListingEditor").then((m) => ({ default: m.ListingEditor })));
const TeamsPage = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamsPage })));
const TeamPage = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamPage })));
const TeamEditor = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamEditor })));

type Route =
  | { page: "projects" }
  | { page: "project"; id: string }
  | { page: "settings" }
  | { page: "market" }
  | { page: "listing"; id: string }
  | { page: "listing-edit"; id?: string; projectId?: string }
  | { page: "teams" }
  | { page: "team"; id: string }
  | { page: "team-new" };
const parse = (): Route => {
  const [h, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const q = new URLSearchParams(query);
  const m = (re: RegExp) => h.match(re)?.[1];
  if (h.startsWith("p/")) return { page: "project", id: h.slice(2) };
  if (h === "settings") return { page: "settings" };
  if (h === "market") return { page: "market" };
  if (h === "market/new") return { page: "listing-edit", projectId: q.get("project") ?? undefined };
  if (m(/^market\/([\w-]+)\/edit$/)) return { page: "listing-edit", id: m(/^market\/([\w-]+)\/edit$/) };
  if (m(/^market\/([\w-]+)$/)) return { page: "listing", id: m(/^market\/([\w-]+)$/)! };
  if (h === "teams") return { page: "teams" };
  if (h === "teams/new") return { page: "team-new" };
  if (m(/^teams\/([\w-]+)$/)) return { page: "team", id: m(/^teams\/([\w-]+)$/)! };
  return { page: "projects" };
};
const SECTION: Record<Route["page"], string> = {
  projects: "projects",
  project: "projects",
  settings: "settings",
  market: "market",
  listing: "market",
  "listing-edit": "market",
  teams: "teams",
  team: "teams",
  "team-new": "teams",
};
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch {}
  },
};
export const navigate = (hash: string) => void (location.hash = hash);

export function App() {
  const [route, setRoute] = useState<Route>(parse);
  const [role, setRole] = useState<Role>(() => (store.get("buzzin.role") as Role) || "business");
  const [meta, setMeta] = useState<{ mock: boolean; model: string } | null>(null);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [teamId, setTeamId] = useState<string | null>(() => store.get("buzzin.team"));
  const loadTeams = useCallback(() => api.teams().then(setTeams).catch(() => {}), []);
  const team = teams.find((t) => t.id === teamId) ?? null;
  const pickTeam = (id: string | null) => {
    setTeamId(id);
    store.set("buzzin.team", id);
  };

  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    api.meta().then(setMeta).catch(() => {});
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => store.set("buzzin.role", role), [role]);
  useEffect(() => void loadTeams(), [route.page, loadTeams]);
  const section = SECTION[route.page];
  const navLink = (href: string, id: string, label: string, Icon: typeof Store) => (
    <a href={href} className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5", section === id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}>
      <Icon className="size-4" /> <span className="hidden sm:inline">{label}</span>
    </a>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-5 md:gap-x-6">
          <a href="#/" className="flex items-center gap-2">
            <Logo />
            <span className="text-[17px] font-bold tracking-tight text-ink">Buzzin</span>
          </a>
          <nav className="flex gap-1 text-sm">
            {navLink("#/", "projects", "Projects", FolderKanban)}
            {navLink("#/market", "market", "Marketplace", Store)}
            {navLink("#/teams", "teams", "Teams", Users)}
            {navLink("#/settings", "settings", "Settings", Settings)}
          </nav>
          <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto sm:gap-3">
            {meta?.mock && <Badge tone="violet" className="mr-auto sm:mr-0">Demo<span className="hidden lg:inline"> mode · no model calls</span></Badge>}
            {meta && !meta.mock && <span className="hidden font-mono text-[11px] text-slate-400 xl:inline">{meta.model}</span>}
            {role === "architect" && (
              <select
                aria-label="Acting for team"
                title="The tech team you're acting for on the marketplace"
                value={team?.id ?? ""}
                onChange={(e) => (e.target.value === "__new" ? (location.hash = "/teams/new") : pickTeam(e.target.value || null))}
                className={cx("h-8 max-w-44 rounded-lg border bg-white px-2 text-xs font-medium shadow-sm", team ? "border-slate-300 text-slate-700" : "border-honey-400 text-honey-700")}
              >
                <option value="">Acting for team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
                <option value="__new">+ New team</option>
              </select>
            )}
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
                  <Icon className="size-3.5" /> <span className="hidden sm:inline">{label}</span><span className="sm:hidden">{label.split(" ").pop()}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-5">
        <Suspense fallback={<div className="text-sm text-slate-400">Loading…</div>}>
          {route.page === "projects" && <ProjectsPage />}
          {route.page === "project" && <ProjectPage key={route.id} id={route.id} role={role} />}
          {route.page === "settings" && <SettingsPage role={role} />}
          {route.page === "market" && <MarketplacePage role={role} team={team} />}
          {route.page === "listing" && <ListingPage key={route.id} id={route.id} role={role} team={team} />}
          {route.page === "listing-edit" && <ListingEditor key={`${route.id}-${route.projectId}`} id={route.id} projectId={route.projectId} />}
          {route.page === "teams" && <TeamsPage role={role} />}
          {route.page === "team" && <TeamPage key={route.id} id={route.id} role={role} onChanged={loadTeams} />}
          {route.page === "team-new" && (
            <TeamEditor
              onSaved={(t) => {
                void loadTeams();
                if (role === "architect" && !team) pickTeam(t.id);
                navigate(`/teams/${t.id}`);
              }}
              onCancel={() => history.back()}
            />
          )}
        </Suspense>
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
