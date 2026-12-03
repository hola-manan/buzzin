import { CalendarDays, Plus, Store, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { techMatches } from "../../shared/match";
import { api, type ListingSummary, type Role, type TeamSummary } from "../api";
import { Badge, Button, cx, Empty, ErrorBox, Tabs } from "../components/ui";
import { fmtDate, InterestBadge, ListingBadge, money, ScoreBadge } from "./common";

type Filter = "open" | "awarded" | "closed" | "all";

export function MarketplacePage({ role, team }: { role: Role; team: TeamSummary | null }) {
  const [listings, setListings] = useState<ListingSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const asTeam = role === "architect" && team;

  useEffect(() => {
    api.listings(asTeam ? team.id : null).then(setListings).catch((e) => setError(e.message));
  }, [asTeam, team?.id]);

  const shown = useMemo(() => {
    const xs = (listings ?? []).filter((l) => filter === "all" || l.status === filter);
    return asTeam ? [...xs].sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0)) : xs;
  }, [listings, filter, asTeam]);
  const count = (f: Filter) => (listings ?? []).filter((l) => f === "all" || l.status === f).length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Marketplace</h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "business"
              ? "Post projects with their requirements, budget and value. Tech teams express interest; you pick the team."
              : asTeam
                ? `Projects ranked by how well they match ${team.name}'s skills, past work and free capacity.`
                : "Browse open projects and express interest on behalf of your team."}
          </p>
        </div>
        {role === "business" && (
          <a href="#/market/new">
            <Button variant="primary" icon={<Plus className="size-4" />}>Post a project</Button>
          </a>
        )}
      </div>

      {role === "architect" && !team && (
        <div className="rounded-xl border border-honey-200 bg-honey-50 px-4 py-3 text-sm text-honey-700">
          Choose the team you're acting for in the header to see match scores and express interest. No team yet? <a className="font-medium underline" href="#/teams/new">Create its profile</a>.
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}

      <Tabs<Filter>
        value={filter}
        onChange={setFilter}
        tabs={[
          { id: "open", label: "Open", count: count("open") },
          { id: "awarded", label: "Awarded", count: count("awarded") },
          { id: "closed", label: "Closed", count: count("closed") },
          { id: "all", label: "All", count: count("all") },
        ]}
      />

      {listings && shown.length === 0 && (
        <Empty icon={<Store className="size-6" />} title={filter === "open" ? "No open projects" : "Nothing here"}>
          {role === "business" ? "Post a project, or open a Buzzin project with an approved design and use “Post to marketplace”." : "Check back later, or switch the filter."}
        </Empty>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((l) => (
          <ListingCard key={l.id} l={l} team={asTeam ? team : null} />
        ))}
      </div>
    </div>
  );
}

function ListingCard({ l, team }: { l: ListingSummary; team: TeamSummary | null }) {
  const has = (need: string) => !!team?.skills.some((s) => techMatches(need, s.name));
  return (
    <a href={`#/market/${l.id}`} className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-honey-400 hover:shadow">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <ListingBadge status={l.status} />
            {l.myInterest && <InterestBadge status={l.myInterest.status} />}
            {l.projectId && <Badge tone="amber">Buzzin design</Badge>}
          </div>
          <h3 className="mt-1.5 font-semibold text-slate-900 group-hover:text-honey-700">{l.title}</h3>
          <p className="text-xs text-slate-400">{[l.businessUnit, l.contact].filter(Boolean).join(" · ")}</p>
        </div>
        {l.match && <ScoreBadge score={l.match.score} />}
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-slate-600">{l.summary}</p>
      <div className="mt-3 flex flex-wrap gap-1">
        {l.techNeeds.slice(0, 8).map((n) => (
          <span
            key={n.name}
            className={cx(
              "rounded-md px-1.5 py-0.5 text-[11px] ring-1 ring-inset",
              team ? (has(n.name) ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : n.importance === "must" ? "bg-red-50 text-red-700 ring-red-200" : "bg-slate-50 text-slate-500 ring-slate-200") : "bg-slate-50 text-slate-600 ring-slate-200",
            )}
          >
            {n.name}
            {n.importance === "nice" && <span className="text-slate-400"> · nice</span>}
          </span>
        ))}
        {l.techNeeds.length > 8 && <span className="px-1 text-[11px] text-slate-400">+{l.techNeeds.length - 8}</span>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500" style={{ marginTop: "0.875rem" }}>
        <span><span className="font-semibold text-slate-800">{money(l.budget, l.currency)}</span> budget</span>
        {l.value.amount != null && <span><span className="font-semibold text-slate-800">{money(l.value.amount, l.currency)}</span> value</span>}
        <span className="flex items-center gap-1"><CalendarDays className="size-3.5" /> {fmtDate(l.timeline.startBy)} · {l.timeline.durationWeeks} wk</span>
        <span className="flex items-center gap-1"><Users className="size-3.5" /> {l.estimatedFte} FTE</span>
        <span className="ml-auto">{l.awardedTeam ? <>Awarded to <span className="font-medium text-slate-700">{l.awardedTeam.name}</span></> : `${l.interestCount} interested`}</span>
      </div>
    </a>
  );
}
