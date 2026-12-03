import { ArrowLeft, Loader2, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ListingInput, type Currency, type TechNeed } from "../../shared/marketplace";
import { addDays, today } from "../../shared/match";
import type { CatalogEntry } from "../../shared/schemas";
import { api, type ListingDraft, type ProjectSummary } from "../api";
import { navigate } from "../App";
import { Button, Card, ErrorBox, Input, Textarea } from "../components/ui";
import { CURRENCIES, Field, Select } from "./common";

const blank = (): ListingDraft => ({
  title: "",
  businessUnit: "",
  contact: "",
  summary: "",
  requirements: [],
  techNeeds: [],
  currency: "USD",
  budget: null,
  value: { amount: null, description: "" },
  timeline: { startBy: addDays(today(), 30), durationWeeks: 12 },
  estimatedFte: 3,
  projectId: null,
});

export function ListingEditor({ id, projectId }: { id?: string; projectId?: string }) {
  const [f, setF] = useState<ListingDraft | null>(id || projectId ? null : blank());
  const [reqText, setReqText] = useState("");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fill = (d: ListingDraft) => {
    setF(d);
    setReqText(d.requirements.join("\n"));
  };
  const prefill = (pid: string) =>
    api
      .draftFromProject(pid)
      .then(fill)
      .catch((e) => setError(e.message));

  useEffect(() => {
    api.projects().then((ps) => setProjects(ps.filter((p) => p.stages.design === "approved" || p.stages.design === "awaiting_review"))).catch(() => {});
    api.config().then((c) => setCatalog(c.catalog.filter((x) => x.enabled))).catch(() => {});
    if (id) api.listing(id).then(({ listing: { id: _i, status: _s, awardedInterestId: _a, interests: _x, createdAt: _c, updatedAt: _u, ...rest } }) => fill(rest)).catch((e) => setError(e.message));
    else if (projectId) void prefill(projectId);
  }, [id, projectId]);

  if (!f) return error ? <ErrorBox>{error}</ErrorBox> : <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Preparing the listing…</div>;

  const set = <K extends keyof ListingDraft>(k: K, v: ListingDraft[K]) => setF({ ...f, [k]: v });
  const setNeed = (i: number, patch: Partial<TechNeed>) => set("techNeeds", f.techNeeds.map((n, k) => (k === i ? { ...n, ...patch } : n)));
  const num = (v: string) => (v === "" ? null : Number(v));

  const save = async () => {
    setError(null);
    const parsed = ListingInput.safeParse({ ...f, requirements: reqText.split("\n").map((r) => r.trim()).filter(Boolean) });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => `${i.path.join(".") || "listing"}: ${i.message}`).join("; "));
      return;
    }
    setBusy(true);
    try {
      const l = id ? await api.saveListing(id, parsed.data) : await api.createListing(parsed.data);
      navigate(`/market/${l.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <a href={id ? `#/market/${id}` : "#/market"} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"><ArrowLeft className="size-3" /> {id ? "Listing" : "Marketplace"}</a>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{id ? "Edit listing" : "Post a project"}</h1>
      </div>

      {!id && projects.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <Sparkles className="size-4 text-honey-600" />
            <span className="text-sm text-slate-700">Prefill from a Buzzin project. Requirements come from the process and NFRs, and technical needs from the design.</span>
            <Select className="ml-auto w-64" value={f.projectId ?? ""} onChange={(e) => (e.target.value ? prefill(e.target.value) : fill(blank()))}>
              <option value="">Don't link a project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.stages.design !== "approved" ? " (design not approved)" : ""}</option>
              ))}
            </Select>
          </div>
        </Card>
      )}

      <Card title="The project">
        <div className="space-y-3">
          <Field label="Title"><Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Supplier onboarding" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Business unit"><Input value={f.businessUnit} onChange={(e) => set("businessUnit", e.target.value)} placeholder="Procurement" /></Field>
            <Field label="Contact"><Input value={f.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Name or role" /></Field>
          </div>
          <Field label="Summary"><Textarea rows={4} value={f.summary} onChange={(e) => set("summary", e.target.value)} /></Field>
          <Field label="Requirements" hint="One per line."><Textarea rows={8} value={reqText} onChange={(e) => setReqText(e.target.value)} /></Field>
        </div>
      </Card>

      <Card
        title="Technical needs"
        subtitle="Teams are matched against these. Must-haves count double."
        actions={
          catalog.length > 0 && (
            <Select
              className="h-8 w-48 text-xs"
              value=""
              onChange={(e) => {
                const c = catalog.find((x) => x.id === e.target.value);
                if (c && !f.techNeeds.some((n) => n.name === c.name)) set("techNeeds", [...f.techNeeds, { name: c.name, version: c.version, importance: "must" }]);
              }}
            >
              <option value="">Add from the catalog…</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>{c.name} {c.version}</option>
              ))}
            </Select>
          )
        }
      >
        <div className="space-y-2">
          {f.techNeeds.map((n, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_110px_110px_32px] gap-2">
              <Input value={n.name} onChange={(e) => setNeed(i, { name: e.target.value })} placeholder="Technology" aria-label="Technology" />
              <Input value={n.version ?? ""} onChange={(e) => setNeed(i, { version: e.target.value || null })} placeholder="Version" aria-label="Version" />
              <Select value={n.importance} onChange={(e) => setNeed(i, { importance: e.target.value as TechNeed["importance"] })} aria-label="Importance">
                <option value="must">Must-have</option>
                <option value="nice">Nice to have</option>
              </Select>
              <button className="rounded text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label="Remove" onClick={() => set("techNeeds", f.techNeeds.filter((_, k) => k !== i))}><X className="mx-auto size-4" /></button>
            </div>
          ))}
          <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => set("techNeeds", [...f.techNeeds, { name: "", version: null, importance: "must" }])}>Add a technology</Button>
        </div>
      </Card>

      <Card title="Budget, value and timeline">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Currency">
            <Select value={f.currency} onChange={(e) => set("currency", e.target.value as Currency)}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Budget"><Input type="number" min={0} step={1000} value={f.budget ?? ""} onChange={(e) => set("budget", num(e.target.value))} placeholder="Required" /></Field>
          <Field label="Annual business value"><Input type="number" min={0} step={1000} value={f.value.amount ?? ""} onChange={(e) => set("value", { ...f.value, amount: num(e.target.value) })} placeholder="Optional" /></Field>
          <Field label="Team size (FTE)"><Input type="number" min={0.5} step={0.5} value={f.estimatedFte} onChange={(e) => set("estimatedFte", Number(e.target.value))} /></Field>
          <Field label="Start by"><Input type="date" value={f.timeline.startBy} onChange={(e) => set("timeline", { ...f.timeline, startBy: e.target.value })} /></Field>
          <Field label="Duration (weeks)"><Input type="number" min={1} value={f.timeline.durationWeeks} onChange={(e) => set("timeline", { ...f.timeline, durationWeeks: Math.round(Number(e.target.value)) })} /></Field>
          <Field label="Value description" className="sm:col-span-2"><Input value={f.value.description} onChange={(e) => set("value", { ...f.value, description: e.target.value })} placeholder="What changes for the business" /></Field>
        </div>
      </Card>

      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => history.back()}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={save}>{id ? "Save changes" : "Post to marketplace"}</Button>
      </div>
    </div>
  );
}
