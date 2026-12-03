import { ArrowLeft, Award, Ban, CheckCircle2, ExternalLink, Loader2, Lock, Pencil, RefreshCw, RotateCcw, Send, Sparkles, Star, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Interest, Listing, Team } from "../../shared/marketplace";
import { estimateCost, isActive } from "../../shared/match";
import { api, type Capacity, type ListingDetail, type Role, type TeamSummary } from "../api";
import { navigate } from "../App";
import { Badge, Button, Card, cx, ErrorBox, Input, Textarea } from "../components/ui";
import { Fact, Field, fmtDate, InterestBadge, LEVEL_META, ListingBadge, MatchPanel, money, ScoreBadge } from "./common";

export function ListingPage({ id, role, team }: { id: string; role: Role; team: TeamSummary | null }) {
  const asTeam = role === "architect" ? team : null;
  const [d, setD] = useState<ListingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => api.listing(id, asTeam?.id).then(setD).catch((e) => setError(e.message)), [id, asTeam?.id]);
  useEffect(() => void load(), [load]);
  const pending = d?.listing.interests.some((i) => i.assessmentStatus === "pending");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [pending, load]);

  const act = async (key: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      after ? after() : await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!d) return error ? <ErrorBox>{error}</ErrorBox> : <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</div>;
  const l = d.listing;
  const isBiz = role === "business";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <a href="#/market" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"><ArrowLeft className="size-3" /> Marketplace</a>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">{l.title}</h1>
            <ListingBadge status={l.status} />
          </div>
          <p className="text-sm text-slate-500">{[l.businessUnit, l.contact && `Contact: ${l.contact}`].filter(Boolean).join(" · ") || "—"}</p>
        </div>
        {isBiz && (
          <div className="flex flex-wrap gap-2">
            {l.status === "open" && <a href={`#/market/${l.id}/edit`}><Button size="sm" icon={<Pencil className="size-3.5" />}>Edit</Button></a>}
            {l.status === "open" && <Button size="sm" icon={<Lock className="size-3.5" />} loading={busy === "close"} onClick={() => act("close", () => api.closeListing(l.id))}>Close</Button>}
            {l.status === "closed" && <Button size="sm" icon={<RotateCcw className="size-3.5" />} loading={busy === "reopen"} onClick={() => act("reopen", () => api.reopenListing(l.id))}>Reopen</Button>}
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="size-3.5" />}
              loading={busy === "delete"}
              onClick={() => confirm(`Delete "${l.title}"${l.status === "awarded" ? " and release the awarded team's capacity" : ""}?`) && act("delete", () => api.deleteListing(l.id), () => navigate("/market"))}
            >
              Delete
            </Button>
          </div>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Card title="About the project">
            <p className="whitespace-pre-line text-sm text-slate-700">{l.summary}</p>
            {l.value.description && (
              <div className="mt-4 rounded-lg bg-honey-50 px-3.5 py-2.5 text-sm text-slate-700">
                <span className="font-semibold text-honey-700">Business value. </span>
                {l.value.description}
              </div>
            )}
            {d.project && (
              <a href={`#/p/${d.project.id}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-honey-700 hover:underline">
                <ExternalLink className="size-3.5" /> Open the Buzzin design and architecture diagram
              </a>
            )}
          </Card>
          <Card title={`Requirements (${l.requirements.length})`}>
            <ul className="space-y-1.5 text-sm text-slate-700">
              {l.requirements.map((r, i) => (
                <li key={i} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-honey-500" />{r}</li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <dl className="grid grid-cols-2 gap-4">
              <Fact label="Budget">{money(l.budget, l.currency, false)}</Fact>
              <Fact label="Annual value">{money(l.value.amount, l.currency, false)}</Fact>
              <Fact label="Start by">{fmtDate(l.timeline.startBy)}</Fact>
              <Fact label="Duration">{l.timeline.durationWeeks} weeks</Fact>
              <Fact label="Team size">{l.estimatedFte} FTE</Fact>
              <Fact label="Interested">{d.interestCount} team{d.interestCount === 1 ? "" : "s"}</Fact>
            </dl>
          </Card>
          <Card title="Technical needs">
            <div className="space-y-1.5">
              {l.techNeeds.length === 0 && <p className="text-sm text-slate-400">None specified.</p>}
              {l.techNeeds.map((n) => {
                const hit = d.match?.matched.find((m) => m.need === n.name);
                return (
                  <div key={n.name} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-slate-700">{n.name} {n.version && <span className="text-slate-400">{n.version}</span>}</span>
                    <span className="flex shrink-0 gap-1">
                      {d.match && (hit ? <Badge tone={LEVEL_META[hit.level].tone}>{LEVEL_META[hit.level].label}</Badge> : <Badge tone="red">Gap</Badge>)}
                      <Badge tone={n.importance === "must" ? "amber" : "slate"}>{n.importance === "must" ? "Must" : "Nice"}</Badge>
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      {isBiz ? (
        <BusinessInterests d={d} busy={busy} act={act} />
      ) : asTeam ? (
        <TeamView d={d} team={d.teams[asTeam.id] ?? { ...asTeam }} busy={busy} act={act} />
      ) : (
        <div className="rounded-xl border border-honey-200 bg-honey-50 px-4 py-3 text-sm text-honey-700">Choose the team you're acting for in the header to see your fit and express interest.</div>
      )}
    </div>
  );
}

type Act = (key: string, fn: () => Promise<unknown>, after?: () => void) => Promise<void>;

// ───────────────────────────── business: compare + pick ─────────────────────────────

const RANK: Record<Interest["status"], number> = { selected: 0, shortlisted: 1, submitted: 2, not_selected: 3, declined: 4, withdrawn: 5 };
const fitOf = (i: Interest) => i.assessment?.fitScore ?? i.match.score;

function BusinessInterests({ d, busy, act }: { d: ListingDetail; busy: string | null; act: Act }) {
  const l = d.listing;
  const interests = [...l.interests].sort((a, b) => RANK[a.status] - RANK[b.status] || fitOf(b) - fitOf(a));
  const awarded = l.interests.find((i) => i.id === l.awardedInterestId);
  if (!interests.length)
    return (
      <Card title="Interested teams">
        <p className="text-sm text-slate-500">No team has expressed interest yet. Tech teams see this listing on the marketplace, ranked by how well it matches them.</p>
      </Card>
    );
  return (
    <div className="space-y-5">
      {awarded && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <Award className="size-5 shrink-0" />
          <span>
            Awarded to <span className="font-semibold">{d.teams[awarded.teamId]?.name ?? "a deleted team"}</span>: {awarded.proposedFte} FTE from {fmtDate(awarded.proposedStart)} for {awarded.durationWeeks} weeks, {money(awarded.proposedCost, l.currency, false)}. Their capacity is committed for that window.
          </span>
        </div>
      )}
      <Card title={`Interested teams (${interests.filter((i) => i.status !== "withdrawn").length})`} subtitle="Match is computed from skills, past work and free capacity. AI fit adds the Fit Assessor's judgement of the proposal." bodyClassName="p-0">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                <th className="px-5 py-2 font-medium">Team</th>
                <th className="px-3 py-2 font-medium">Match</th>
                <th className="px-3 py-2 font-medium">AI fit</th>
                <th className="px-3 py-2 font-medium">FTE</th>
                <th className="px-3 py-2 font-medium">Cost</th>
                <th className="px-3 py-2 font-medium">Start · weeks</th>
                <th className="px-5 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {interests.map((i) => {
                const t = d.teams[i.teamId];
                const over = i.proposedCost > l.budget;
                return (
                  <tr key={i.id} className={cx("border-b border-slate-50 last:border-0", ["withdrawn", "declined", "not_selected"].includes(i.status) && "opacity-55")}>
                    <td className="px-5 py-2.5">
                      <button className="text-left font-medium text-slate-900 hover:text-honey-700" onClick={() => document.getElementById(`interest-${i.id}`)?.scrollIntoView({ behavior: "smooth" })}>{t?.name ?? "Deleted team"}</button>
                      <div className="text-xs text-slate-400">{t?.lead}</div>
                    </td>
                    <td className="px-3 py-2.5"><ScoreBadge score={i.match.score} size="sm" /></td>
                    <td className="px-3 py-2.5">{i.assessment ? <ScoreBadge score={i.assessment.fitScore} size="sm" /> : i.assessmentStatus === "pending" ? <Loader2 className="size-4 animate-spin text-slate-400" /> : <span className="text-xs text-red-500">failed</span>}</td>
                    <td className={cx("px-3 py-2.5 tabular-nums", i.proposedFte < l.estimatedFte && "text-honey-700")}>{i.proposedFte}<span className="text-slate-400"> / {l.estimatedFte}</span></td>
                    <td className={cx("px-3 py-2.5 tabular-nums", over ? "font-medium text-red-600" : "text-slate-700")}>
                      {money(i.proposedCost, l.currency)}
                      <div className="text-[11px] font-normal text-slate-400">{Math.round((i.proposedCost / l.budget) * 100)}% of budget</div>
                    </td>
                    <td className={cx("px-3 py-2.5", i.proposedStart > l.timeline.startBy && "text-honey-700")}>{fmtDate(i.proposedStart)} · {i.durationWeeks}</td>
                    <td className="px-5 py-2.5"><InterestBadge status={i.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {interests.map((i) => (
        <InterestCard key={i.id} i={i} l={l} team={d.teams[i.teamId]} busy={busy} act={act} />
      ))}
    </div>
  );
}

function InterestCard({ i, l, team, busy, act }: { i: Interest; l: Listing; team: (Team & Capacity) | undefined; busy: string | null; act: Act }) {
  const open = l.status === "open";
  const triage = open && ["submitted", "shortlisted", "declined"].includes(i.status);
  const a = i.assessment;
  return (
    <section id={`interest-${i.id}`} className={cx("scroll-mt-20 rounded-xl border bg-white shadow-sm", i.status === "selected" ? "border-emerald-300 ring-2 ring-emerald-100" : "border-slate-200")}>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {team ? <a href={`#/teams/${team.id}`} className="font-semibold text-slate-900 hover:text-honey-700">{team.name}</a> : <span className="font-semibold text-slate-500">Deleted team</span>}
            <InterestBadge status={i.status} />
          </div>
          <p className="text-xs text-slate-400">
            {team && <>{team.lead} · {team.availableFte} of {team.capacity.totalFte} FTE free today · </>}submitted {new Date(i.submittedAt).toLocaleDateString()}
          </p>
        </div>
        <ScoreBadge score={i.match.score} label="Match" />
        {a && <ScoreBadge score={a.fitScore} label={`AI fit · ${a.verdict}`} />}
      </header>
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="space-y-4">
          <blockquote className="border-l-2 border-honey-400 pl-3 text-sm italic text-slate-700">{i.pitch}</blockquote>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Approach</h4>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{i.approach}</p>
          </div>
          <dl className="grid grid-cols-4 gap-3">
            <Fact label="FTE">{i.proposedFte}</Fact>
            <Fact label="Cost">{money(i.proposedCost, l.currency)}</Fact>
            <Fact label="Start">{fmtDate(i.proposedStart)}</Fact>
            <Fact label="Weeks">{i.durationWeeks}</Fact>
          </dl>
          <MatchPanel match={i.match} />
        </div>
        <div className="rounded-lg bg-slate-50 p-4">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Sparkles className="size-3.5 text-violet-500" /> Fit Assessor</h4>
          {i.assessmentStatus === "pending" && <p className="mt-2 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Assessing this proposal…</p>}
          {i.assessmentStatus === "error" && (
            <div className="mt-2 space-y-2 text-sm text-red-600">
              <p>Assessment failed: {i.assessmentError}</p>
              <Button size="sm" icon={<RefreshCw className="size-3.5" />} loading={busy === `assess-${i.id}`} onClick={() => act(`assess-${i.id}`, () => api.reassess(l.id, i.id))}>Retry</Button>
            </div>
          )}
          {a && (
            <div className="mt-2 space-y-3 text-sm">
              <p className="text-slate-700">{a.summary}</p>
              <AList title="Strengths" items={a.strengths} tone="text-emerald-600" mark="+" />
              <AList title="Risks" items={a.risks} tone="text-red-500" mark="!" />
              <AList title="Ask the team" items={a.questionsForTeam} tone="text-violet-500" mark="?" />
              {i.assessmentStatus === "done" && (
                <button className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600" onClick={() => act(`assess-${i.id}`, () => api.reassess(l.id, i.id))}><RefreshCw className="size-3" /> Re-assess</button>
              )}
            </div>
          )}
        </div>
      </div>
      {triage && (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">
          {i.status === "declined" ? (
            <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} loading={busy === `st-${i.id}`} onClick={() => act(`st-${i.id}`, () => api.setInterestStatus(l.id, i.id, "submitted"))}>Restore</Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" icon={<Ban className="size-3.5" />} loading={busy === `dec-${i.id}`} onClick={() => act(`dec-${i.id}`, () => api.setInterestStatus(l.id, i.id, "declined"))}>Decline</Button>
              <Button
                size="sm"
                icon={<Star className={cx("size-3.5", i.status === "shortlisted" && "fill-violet-500 text-violet-500")} />}
                loading={busy === `st-${i.id}`}
                onClick={() => act(`st-${i.id}`, () => api.setInterestStatus(l.id, i.id, i.status === "shortlisted" ? "submitted" : "shortlisted"))}
              >
                {i.status === "shortlisted" ? "Shortlisted" : "Shortlist"}
              </Button>
              <Button
                size="sm"
                variant="success"
                icon={<CheckCircle2 className="size-3.5" />}
                loading={busy === `sel-${i.id}`}
                onClick={() => confirm(`Award "${l.title}" to ${team?.name ?? "this team"}? The other teams are notified as not selected and this team's capacity is committed.`) && act(`sel-${i.id}`, () => api.selectInterest(l.id, i.id))}
              >
                Select team
              </Button>
            </>
          )}
        </footer>
      )}
    </section>
  );
}

function AList({ title, items, tone, mark }: { title: string; items: string[]; tone: string; mark: string }) {
  if (!items.length) return null;
  return (
    <div>
      <h5 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h5>
      <ul className="mt-1 space-y-1">
        {items.map((x, k) => (
          <li key={k} className="flex gap-2 text-slate-700"><span className={cx("w-3 shrink-0 text-center font-bold", tone)}>{mark}</span>{x}</li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────────── tech team: fit + express interest ─────────────────────────────

function TeamView({ d, team, busy, act }: { d: ListingDetail; team: Team & Partial<Capacity>; busy: string | null; act: Act }) {
  const l = d.listing;
  const mine = [...l.interests].reverse().find((i) => i.teamId === team.id);
  const live = mine && mine.status !== "withdrawn";
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Card title={`${team.name}'s fit`} subtitle="Deterministic: skills vs technical needs, relevant past work, and FTE free in the project window." actions={d.match && <ScoreBadge score={d.match.score} />}>
        {d.match && <MatchPanel match={d.match} />}
        {d.match && d.match.relevantWork.length > 0 && (
          <p className="mt-3 text-xs text-slate-500">Relevant work: {d.match.relevantWork.join(" · ")}</p>
        )}
      </Card>
      {live ? (
        <Card title="Your interest" actions={<InterestBadge status={mine.status} />}>
          <div className="space-y-3 text-sm">
            <blockquote className="border-l-2 border-honey-400 pl-3 italic text-slate-700">{mine.pitch}</blockquote>
            <dl className="grid grid-cols-4 gap-3">
              <Fact label="FTE">{mine.proposedFte}</Fact>
              <Fact label="Cost">{money(mine.proposedCost, l.currency)}</Fact>
              <Fact label="Start">{fmtDate(mine.proposedStart)}</Fact>
              <Fact label="Weeks">{mine.durationWeeks}</Fact>
            </dl>
            <p className="text-slate-500">
              {mine.status === "selected"
                ? "Your team was selected. The capacity is committed on your team profile."
                : mine.status === "not_selected"
                  ? "The business selected another team."
                  : mine.status === "declined"
                    ? "The business declined this proposal."
                    : mine.status === "shortlisted"
                      ? "You're on the shortlist. The business may reach out with questions."
                      : "Submitted. The business compares every interested team before picking one. Proposals are sealed: other teams can't see yours."}
            </p>
            {isActive(mine) && l.status === "open" && (
              <Button size="sm" variant="danger" icon={<Undo2 className="size-3.5" />} loading={busy === "withdraw"} onClick={() => confirm("Withdraw your interest?") && act("withdraw", () => api.withdrawInterest(l.id, mine.id))}>
                Withdraw interest
              </Button>
            )}
          </div>
        </Card>
      ) : l.status !== "open" ? (
        <Card title="Express interest"><p className="text-sm text-slate-500">This listing is {l.status} and no longer takes interest.</p></Card>
      ) : (
        <InterestForm l={l} team={team} busy={busy} act={act} />
      )}
    </div>
  );
}

function InterestForm({ l, team, busy, act }: { l: Listing; team: Team; busy: string | null; act: Act }) {
  const sameCcy = team.currency === l.currency;
  const fte0 = Math.min(l.estimatedFte, team.capacity.totalFte);
  const [f, setF] = useState({
    pitch: "",
    approach: "",
    proposedFte: fte0,
    proposedCost: sameCcy ? estimateCost(team.dayRate, fte0, l.timeline.durationWeeks) : 0,
    proposedStart: team.capacity.availableFrom > l.timeline.startBy ? team.capacity.availableFrom : l.timeline.startBy,
    durationWeeks: l.timeline.durationWeeks,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === "" ? 0 : Number(v));
  const ok = f.pitch.trim() && f.approach.trim() && f.proposedFte > 0 && f.durationWeeks > 0;
  return (
    <Card title="Express interest" subtitle="Your proposal is sealed: only the business sees it. The Fit Assessor reviews it for them.">
      <div className="space-y-3">
        <Field label="Pitch" hint="One or two sentences: why your team.">
          <Textarea rows={2} value={f.pitch} onChange={(e) => set("pitch", e.target.value)} placeholder="We built the vendor portal this extends…" />
        </Field>
        <Field label="Approach" hint="How you'd deliver: phases, key technical choices, how you'd cover any skill gaps.">
          <Textarea rows={5} value={f.approach} onChange={(e) => set("approach", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="FTE"><Input type="number" min={0.5} step={0.5} value={f.proposedFte} onChange={(e) => set("proposedFte", num(e.target.value))} /></Field>
          <Field label={`Cost (${l.currency})`}><Input type="number" min={0} step={1000} value={f.proposedCost} onChange={(e) => set("proposedCost", num(e.target.value))} /></Field>
          <Field label="Start"><Input type="date" value={f.proposedStart} onChange={(e) => set("proposedStart", e.target.value)} /></Field>
          <Field label="Weeks"><Input type="number" min={1} value={f.durationWeeks} onChange={(e) => set("durationWeeks", Math.round(num(e.target.value)))} /></Field>
        </div>
        <p className="text-[11px] text-slate-400">
          Budget {money(l.budget, l.currency, false)}
          {f.proposedCost > l.budget && <span className="text-red-500"> · your cost is over budget</span>}
          {sameCcy && team.dayRate ? ` · cost prefilled from your day rate (${money(team.dayRate, team.currency, false)} × FTE × 5 × weeks)` : ""}
        </p>
        <div className="flex justify-end">
          <Button variant="primary" icon={<Send className="size-3.5" />} disabled={!ok} loading={busy === "interest"} onClick={() => act("interest", () => api.expressInterest(l.id, { teamId: team.id, ...f }))}>
            Submit interest
          </Button>
        </div>
      </div>
    </Card>
  );
}
