import { ArrowLeft, Briefcase, CalendarDays, Loader2, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { TeamInput, type Currency, type SkillLevel, type Team, type WorkItem } from "../../shared/marketplace";
import { today } from "../../shared/match";
import { api, type Role, type TeamDetail, type TeamSummary } from "../api";
import { navigate } from "../App";
import { Badge, Button, Card, cx, Empty, ErrorBox, Input, Textarea } from "../components/ui";
import { csv, CURRENCIES, Fact, Field, fmtDate, fromCsv, InterestBadge, LEVEL_META, ListingBadge, money, Select } from "./common";

const LEVELS: SkillLevel[] = ["expert", "proficient", "familiar"];

function CapacityBar({ total, committed }: { total: number; committed: number }) {
  const used = Math.min(1, committed / total);
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-slate-500"><span className="font-semibold text-slate-900">{Math.max(0, total - committed)}</span> of {total} FTE free today</span>
        {committed > 0 && <span className="text-slate-400">{committed} committed</span>}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-emerald-100">
        <div className="h-full rounded-full bg-slate-400" style={{ width: `${used * 100}%` }} />
      </div>
    </div>
  );
}

export function TeamsPage({ role }: { role: Role }) {
  const [teams, setTeams] = useState<TeamSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void api.teams().then(setTeams).catch((e) => setError(e.message)), []);
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Tech teams</h1>
          <p className="mt-1 text-sm text-slate-500">Capacity, skills and track record. These profiles drive the marketplace match scores.</p>
        </div>
        {role === "architect" && <a href="#/teams/new"><Button variant="primary" icon={<Plus className="size-4" />}>New team</Button></a>}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {teams?.length === 0 && (
        <Empty icon={<Users className="size-6" />} title="No teams yet">
          {role === "architect" ? "Create your team's profile to start expressing interest in projects." : "Tech teams create their profiles from the Tech Architect role."}
        </Empty>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {teams?.map((t) => (
          <a key={t.id} href={`#/teams/${t.id}`} className="group flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-honey-400 hover:shadow">
            <div>
              <h3 className="font-semibold text-slate-900 group-hover:text-honey-700">{t.name}</h3>
              <p className="text-xs text-slate-400">{t.lead}{t.dayRate ? ` · ${money(t.dayRate, t.currency, false)}/day` : ""}</p>
            </div>
            <CapacityBar total={t.capacity.totalFte} committed={t.committedFte} />
            <div className="flex flex-wrap gap-1">
              {[...t.skills].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)).slice(0, 7).map((s) => (
                <Badge key={s.name} tone={LEVEL_META[s.level].tone}>{s.name}</Badge>
              ))}
            </div>
            <p className="mt-auto text-xs text-slate-400">{t.history.length} past projects · {t.activeInterests} open interests · {t.engagements} awarded</p>
          </a>
        ))}
      </div>
    </div>
  );
}

export function TeamPage({ id, role, onChanged }: { id: string; role: Role; onChanged: () => void }) {
  const [d, setD] = useState<TeamDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.team(id).then(setD).catch((e) => setError(e.message));
  useEffect(() => void load(), [id]);

  if (!d) return error ? <ErrorBox>{error}</ErrorBox> : <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</div>;
  const t = d.team;
  if (editing)
    return (
      <TeamEditor
        team={t}
        onSaved={() => {
          setEditing(false);
          onChanged();
          void load();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  const del = async () => {
    if (!confirm(`Delete the profile of ${t.name}?`)) return;
    try {
      await api.deleteTeam(t.id);
      onChanged();
      navigate("/teams");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a href="#/teams" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"><ArrowLeft className="size-3" /> Teams</a>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.name}</h1>
          <p className="text-sm text-slate-500">Lead: {t.lead || "—"}</p>
        </div>
        {role === "architect" && (
          <div className="flex gap-2">
            <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>Edit profile</Button>
            <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={del}>Delete</Button>
          </div>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {t.description && <Card><p className="text-sm text-slate-700">{t.description}</p></Card>}
          <Card title={`History of work (${t.history.length})`}>
            {t.history.length === 0 && <p className="text-sm text-slate-400">No past projects listed.</p>}
            <ol className="space-y-4">
              {[...t.history].sort((a, b) => b.year - a.year).map((h) => (
                <li key={h.id} className="relative border-l-2 border-slate-100 pl-4">
                  <span className="absolute -left-[5px] top-1.5 size-2 rounded-full bg-honey-500" />
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold text-slate-900">{h.title}</span>
                    <span className="text-xs text-slate-400">{[h.client, h.year].filter(Boolean).join(" · ")}</span>
                  </div>
                  {h.summary && <p className="mt-0.5 text-sm text-slate-600">{h.summary}</p>}
                  {h.outcome && <p className="mt-0.5 text-sm text-emerald-700">→ {h.outcome}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-1">{h.technologies.map((x) => <Badge key={x}>{x}</Badge>)}</div>
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Marketplace activity">
            {d.engagements.length === 0 && d.interests.length === 0 && <p className="text-sm text-slate-400">No interests or awarded work yet.</p>}
            <ul className="divide-y divide-slate-100">
              {d.interests.map((i) => (
                <li key={i.interestId} className="flex items-center gap-3 py-2 text-sm">
                  <a href={`#/market/${i.listingId}`} className="min-w-0 flex-1 truncate font-medium text-slate-800 hover:text-honey-700">{i.listingTitle}</a>
                  <span className="text-xs tabular-nums text-slate-400">match {i.score}</span>
                  <ListingBadge status={i.listingStatus} />
                  <InterestBadge status={i.status} />
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-5">
          <Card title="Capacity">
            <div className="space-y-4">
              <CapacityBar total={t.capacity.totalFte} committed={d.committedFte} />
              <dl className="grid grid-cols-2 gap-3">
                <Fact label="Available from">{fmtDate(t.capacity.availableFrom)}</Fact>
                <Fact label="Day rate">{t.dayRate ? money(t.dayRate, t.currency, false) : "—"}</Fact>
              </dl>
              {d.engagements.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Committed</h4>
                  <ul className="mt-1 space-y-1.5">
                    {d.engagements.map((e) => (
                      <li key={e.listingId} className="text-xs text-slate-600">
                        <a className="font-medium text-slate-800 hover:text-honey-700" href={`#/market/${e.listingId}`}>{e.title}</a>
                        <div className="flex items-center gap-1 text-slate-400"><CalendarDays className="size-3" /> {fmtDate(e.start)} → {fmtDate(e.end)} · {e.fte} FTE</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
          <Card title={`Skills (${t.skills.length})`}>
            <div className="space-y-3">
              {LEVELS.map((lv) => {
                const xs = t.skills.filter((s) => s.level === lv);
                if (!xs.length) return null;
                return (
                  <div key={lv}>
                    <h4 className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{LEVEL_META[lv].label}</h4>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {xs.map((s) => <Badge key={s.name} tone={LEVEL_META[lv].tone}>{s.name}<span className="opacity-60"> · {s.years}y</span></Badge>)}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

const blankTeam = (): TeamInput => ({
  name: "",
  lead: "",
  description: "",
  capacity: { totalFte: 5, availableFrom: today() },
  dayRate: null,
  currency: "USD",
  skills: [],
  history: [],
});

export function TeamEditor({ team, onSaved, onCancel }: { team?: Team; onSaved: (t: Team) => void; onCancel: () => void }) {
  const [f, setF] = useState<TeamInput>(() => (team ? { name: team.name, lead: team.lead, description: team.description, capacity: team.capacity, dayRate: team.dayRate, currency: team.currency, skills: team.skills, history: team.history } : blankTeam()));
  const [techText, setTechText] = useState<Record<string, string>>(() => Object.fromEntries(f.history.map((h) => [h.id, csv(h.technologies)])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TeamInput>(k: K, v: TeamInput[K]) => setF({ ...f, [k]: v });
  const setWork = (id: string, patch: Partial<WorkItem>) => set("history", f.history.map((h) => (h.id === id ? { ...h, ...patch } : h)));

  const save = async () => {
    setError(null);
    const parsed = TeamInput.safeParse({ ...f, history: f.history.map((h) => ({ ...h, technologies: fromCsv(techText[h.id] ?? "") })) });
    if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    setBusy(true);
    try {
      onSaved(team ? await api.saveTeam(team.id, parsed.data) : await api.createTeam(parsed.data));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{team ? `Edit ${team.name}` : "New team"}</h1>
      <Card title="Team">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Procurement Platforms" /></Field>
            <Field label="Lead"><Input value={f.lead} onChange={(e) => set("lead", e.target.value)} /></Field>
          </div>
          <Field label="What the team does"><Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
        </div>
      </Card>
      <Card title="Capacity and rate" subtitle="Total FTE the team can put on marketplace work. Awarded projects commit part of it for their duration.">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Total FTE"><Input type="number" min={0.5} step={0.5} value={f.capacity.totalFte} onChange={(e) => set("capacity", { ...f.capacity, totalFte: Number(e.target.value) })} /></Field>
          <Field label="Available from"><Input type="date" value={f.capacity.availableFrom} onChange={(e) => set("capacity", { ...f.capacity, availableFrom: e.target.value })} /></Field>
          <Field label="Day rate per FTE"><Input type="number" min={0} value={f.dayRate ?? ""} onChange={(e) => set("dayRate", e.target.value === "" ? null : Number(e.target.value))} placeholder="Optional" /></Field>
          <Field label="Currency">
            <Select value={f.currency} onChange={(e) => set("currency", e.target.value as Currency)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
        </div>
      </Card>
      <Card title="Tech skills" subtitle="Use product names (e.g. Spring Boot, Apache Kafka). Expert counts fully, proficient 80%, familiar 50%.">
        <div className="space-y-2">
          {f.skills.map((s, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_130px_90px_32px] gap-2">
              <Input value={s.name} aria-label="Skill" onChange={(e) => set("skills", f.skills.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} placeholder="Technology" />
              <Select value={s.level} aria-label="Level" onChange={(e) => set("skills", f.skills.map((x, k) => (k === i ? { ...x, level: e.target.value as SkillLevel } : x)))}>
                {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_META[l].label}</option>)}
              </Select>
              <Input type="number" min={0} aria-label="Years" value={s.years} onChange={(e) => set("skills", f.skills.map((x, k) => (k === i ? { ...x, years: Number(e.target.value) } : x)))} />
              <button className="rounded text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label="Remove" onClick={() => set("skills", f.skills.filter((_, k) => k !== i))}><X className="mx-auto size-4" /></button>
            </div>
          ))}
          {f.skills.length > 0 && <p className="text-[11px] text-slate-400">Name · level · years</p>}
          <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => set("skills", [...f.skills, { name: "", level: "proficient", years: 1 }])}>Add a skill</Button>
        </div>
      </Card>
      <Card title="History of work" subtitle="Past projects. Their technologies count as relevant experience in the match.">
        <div className="space-y-4">
          {f.history.map((h) => (
            <div key={h.id} className={cx("relative space-y-2 rounded-lg border border-slate-200 p-3")}>
              <button className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label="Remove project" onClick={() => set("history", f.history.filter((x) => x.id !== h.id))}><X className="size-4" /></button>
              <div className="grid gap-2 pr-8 sm:grid-cols-[minmax(0,1fr)_180px_90px]">
                <Input value={h.title} onChange={(e) => setWork(h.id, { title: e.target.value })} placeholder="Project title" aria-label="Project title" />
                <Input value={h.client} onChange={(e) => setWork(h.id, { client: e.target.value })} placeholder="Client / business unit" aria-label="Client" />
                <Input type="number" value={h.year} onChange={(e) => setWork(h.id, { year: Number(e.target.value) })} aria-label="Year" />
              </div>
              <Textarea rows={2} value={h.summary} onChange={(e) => setWork(h.id, { summary: e.target.value })} placeholder="What you built" />
              <Input value={techText[h.id] ?? ""} onChange={(e) => setTechText({ ...techText, [h.id]: e.target.value })} placeholder="Technologies, comma-separated" aria-label="Technologies" />
              <Input value={h.outcome} onChange={(e) => setWork(h.id, { outcome: e.target.value })} placeholder="Outcome, e.g. cycle time down 60%" aria-label="Outcome" />
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            icon={<Briefcase className="size-3.5" />}
            onClick={() => set("history", [...f.history, { id: Math.random().toString(36).slice(2, 10), title: "", client: "", year: new Date().getFullYear(), summary: "", technologies: [], outcome: "" }])}
          >
            Add a past project
          </Button>
        </div>
      </Card>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={save}>{team ? "Save profile" : "Create team"}</Button>
      </div>
    </div>
  );
}
