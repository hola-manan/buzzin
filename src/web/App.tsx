import { Briefcase, Store, Users, Wrench } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, type Role, type TeamSummary } from "./api";
import { Badge, cx, Logo } from "./components/ui";
import { ListingPage } from "./market/ListingPage";
import { MarketplacePage } from "./market/MarketplacePage";

// Editors pull in the Zod schemas for client-side validation; load them on demand.
const ListingEditor = lazy(() => import("./market/ListingEditor").then((m) => ({ default: m.ListingEditor })));
const TeamsPage = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamsPage })));
const TeamPage = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamPage })));
const TeamEditor = lazy(() => import("./market/TeamsPage").then((m) => ({ default: m.TeamEditor })));

type Route =
  | { page: "market" }
  | { page: "listing"; id: string }
  | { page: "listing-edit"; id?: string }
  | { page: "teams" }
  | { page: "team"; id: string }
  | { page: "team-new" };

const parse = (): Route => {
  const h = location.hash.replace(/^#\/?/, "").split("?")[0];
  let m: RegExpMatchArray | null;
  if (h === "market/new") return { page: "listing-edit" };
  if ((m = h.match(/^market\/([\w-]+)\/edit$/))) return { page: "listing-edit", id: m[1] };
  if ((m = h.match(/^market\/([\w-]+)$/))) return { page: "listing", id: m[1] };
  if (h === "teams") return { page: "teams" };
  if (h === "teams/new") return { page: "team-new" };
  if ((m = h.match(/^teams\/([\w-]+)$/))) return { page: "team", id: m[1] };
  return { page: "market" };
};
const SECTION: Record<Route["page"], "market" | "teams"> = {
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

const ROLES = [
  ["business", "Business", Briefcase],
  ["team", "Tech team", Wrench],
] as const;

export function App() {
  const [route, setRoute] = useState<Route>(parse);
  const [role, setRole] = useState<Role>(() => (store.get("buzzin.role") === "team" ? "team" : "business"));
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
  const navLink = (href: string, id: typeof section, label: string, Icon: typeof Store) => (
    <a href={href} className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5", section === id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}>
      <Icon className="size-4" /> <span className="hidden sm:inline">{label}</span>
    </a>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-5 md:gap-x-6">
          <a href="#/market" className="flex items-center gap-2">
            <Logo />
            <span className="text-[17px] font-bold tracking-tight text-ink">
              Buzzin<span className="hidden font-medium text-slate-400 md:inline"> Marketplace</span>
            </span>
          </a>
          <nav className="flex gap-1 text-sm">
            {navLink("#/market", "market", "Marketplace", Store)}
            {navLink("#/teams", "teams", "Teams", Users)}
          </nav>
          <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto sm:gap-3">
            {meta?.mock && <Badge tone="violet" className="mr-auto sm:mr-0">Demo<span className="hidden lg:inline"> mode · no model calls</span></Badge>}
            {meta && !meta.mock && <span className="hidden font-mono text-[11px] text-slate-400 xl:inline">{meta.model}</span>}
            {role === "team" && (
              <select
                aria-label="Acting for team"
                title="The tech team you're acting for"
                value={team?.id ?? ""}
                onChange={(e) => (e.target.value === "__new" ? navigate("/teams/new") : pickTeam(e.target.value || null))}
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
              {ROLES.map(([r, label, Icon]) => (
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
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-5">
        <Suspense fallback={<div className="text-sm text-slate-400">Loading…</div>}>
          {route.page === "market" && <MarketplacePage role={role} team={team} />}
          {route.page === "listing" && <ListingPage key={route.id} id={route.id} role={role} team={team} />}
          {route.page === "listing-edit" && <ListingEditor key={route.id ?? "new"} id={route.id} />}
          {route.page === "teams" && <TeamsPage role={role} />}
          {route.page === "team" && <TeamPage key={route.id} id={route.id} role={role} onChanged={loadTeams} />}
          {route.page === "team-new" && (
            <TeamEditor
              onSaved={(t) => {
                void loadTeams();
                if (role === "team" && !team) pickTeam(t.id);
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
