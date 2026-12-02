import { CheckCircle2, ExternalLink, ListChecks, Lock, Plus, Save, Server, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { CatalogEntry, ChecklistItem, Config, StoredTechProfile } from "../../shared/schemas";
import { api, type Role } from "../api";
import { Badge, Button, Card, cx, ErrorBox, Input, Tabs, Textarea } from "./ui";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export function SettingsPage({ role }: { role: Role }) {
  const [tab, setTab] = useState<"checklist" | "catalog">("checklist");
  const [config, setConfig] = useState<Config | null>(null);
  const [profiles, setProfiles] = useState<StoredTechProfile[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.config().then(setConfig).catch((e) => setError(e.message));
    api.profiles().then(setProfiles).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Organisation-wide configuration used by every agent run.</p>
      </div>
      <Tabs
        tabs={[
          { id: "checklist", label: "Gap checklist", count: config?.checklist.filter((c) => c.enabled).length },
          { id: "catalog", label: "Technology catalog", count: config?.catalog.filter((c) => c.enabled).length },
        ]}
        value={tab}
        onChange={setTab}
      />
      {error && <ErrorBox>{error}</ErrorBox>}
      {config && tab === "checklist" && <ChecklistEditor initial={config.checklist} onSaved={setConfig} />}
      {config && tab === "catalog" && <CatalogEditor initial={config.catalog} profiles={profiles} readOnly={role !== "architect"} onSaved={setConfig} />}
    </div>
  );
}

function SaveBar({ dirty, busy, error, saved, onSave }: { dirty: boolean; busy: boolean; error: string | null; saved: boolean; onSave: () => void }) {
  return (
    <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3">
      {error && <span className="text-sm text-red-600">{error}</span>}
      {saved && !dirty && <span className="flex items-center gap-1 text-sm text-emerald-600"><CheckCircle2 className="size-4" /> Saved</span>}
      <Button variant="primary" icon={<Save className="size-4" />} disabled={!dirty} loading={busy} onClick={onSave}>Save changes</Button>
    </div>
  );
}

function useEditor<T>(initial: T[], save: (x: T[]) => Promise<Config>, onSaved: (c: Config) => void) {
  const [items, setItems] = useState(initial);
  const [base, setBase] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(items) !== base;
  const doSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const c = await save(items);
      setBase(JSON.stringify(items));
      setSaved(true);
      onSaved(c);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { items, setItems, dirty, busy, error, saved, doSave };
}

function ChecklistEditor({ initial, onSaved }: { initial: ChecklistItem[]; onSaved: (c: Config) => void }) {
  const ed = useEditor(initial, api.saveChecklist, onSaved);
  const update = (i: number, patch: Partial<ChecklistItem>) => ed.setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const categories = useMemo(() => [...new Set(ed.items.map((i) => i.category))], [ed.items]);

  return (
    <div className="space-y-4">
      <Card
        title={<span className="flex items-center gap-2"><ListChecks className="size-4 text-honey-600" /> Gap checklist</span>}
        subtitle="The Process Analyst checks every enabled item. Blocking items must be closed before the business can approve."
        actions={
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => ed.setItems((xs) => [...xs, { id: `item-${xs.length + 1}`, category: categories[0] ?? "General", title: "", criteria: "", severity: "major", enabled: true }])}>
            Add item
          </Button>
        }
        bodyClassName="p-0"
      >
        <div className="divide-y divide-slate-100">
          {ed.items.map((it, i) => (
            <div key={i} className={cx("grid grid-cols-[auto_1fr_auto] gap-3 px-5 py-3", !it.enabled && "opacity-50")}>
              <input type="checkbox" className="mt-2.5 size-4 accent-amber-500" checked={it.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} title="Enabled" />
              <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                <Input value={it.category} onChange={(e) => update(i, { category: e.target.value })} placeholder="Category" list="categories" />
                <Input value={it.title} onChange={(e) => update(i, { title: e.target.value, id: it.id.startsWith("item-") && e.target.value ? slug(e.target.value) : it.id })} placeholder="Title" className="font-medium" />
                <span className="self-center font-mono text-[11px] text-slate-400">{it.id}</span>
                <Textarea rows={2} value={it.criteria} onChange={(e) => update(i, { criteria: e.target.value })} placeholder="What does 'good' look like?" />
              </div>
              <div className="flex flex-col items-end gap-2">
                <select value={it.severity} onChange={(e) => update(i, { severity: e.target.value as ChecklistItem["severity"] })} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                  <option value="blocking">Blocking</option>
                  <option value="major">Major</option>
                  <option value="minor">Minor</option>
                </select>
                <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => ed.setItems((xs) => xs.filter((_, j) => j !== i))} title="Remove">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </Card>
      <SaveBar dirty={ed.dirty} busy={ed.busy} error={ed.error} saved={ed.saved} onSave={ed.doSave} />
    </div>
  );
}

function CatalogEditor({ initial, profiles, readOnly, onSaved }: { initial: CatalogEntry[]; profiles: StoredTechProfile[]; readOnly: boolean; onSaved: (c: Config) => void }) {
  const ed = useEditor(initial, api.saveCatalog, onSaved);
  const update = (i: number, patch: Partial<CatalogEntry>) => ed.setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const profileFor = (e: CatalogEntry) => profiles.find((p) => p.catalogId === e.id && p.version === e.version);

  return (
    <div className="space-y-4">
      <Card
        title={<span className="flex items-center gap-2"><Server className="size-4 text-honey-600" /> Approved technologies</span>}
        subtitle="Agents get only the name and version. A Tech Researcher agent researches each one on the web (cached per version)."
        actions={
          readOnly ? (
            <Badge><Lock className="size-3" /> Editable by Tech Architects</Badge>
          ) : (
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => ed.setItems((xs) => [...xs, { id: "", name: "", version: "", enabled: true }])}>Add technology</Button>
          )
        }
        bodyClassName="p-0"
      >
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-10 px-5 py-2"></th>
              <th className="px-2 py-2">Name</th>
              <th className="w-40 px-2 py-2">Version</th>
              <th className="px-2 py-2">Research</th>
              <th className="w-10 px-5 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {ed.items.map((e, i) => {
              const p = profileFor(e);
              return (
                <tr key={i} className={cx(!e.enabled && "opacity-50")}>
                  <td className="px-5 py-2"><input type="checkbox" className="size-4 accent-amber-500" checked={e.enabled} disabled={readOnly} onChange={(ev) => update(i, { enabled: ev.target.checked })} /></td>
                  <td className="px-2 py-2">
                    <Input value={e.name} disabled={readOnly} placeholder="e.g. PostgreSQL" onChange={(ev) => update(i, { name: ev.target.value, id: initial.some((x) => x.id === e.id && x.id) ? e.id : slug(ev.target.value) })} />
                  </td>
                  <td className="px-2 py-2"><Input value={e.version} disabled={readOnly} placeholder="e.g. 17" onChange={(ev) => update(i, { version: ev.target.value })} className="font-mono" /></td>
                  <td className="px-2 py-2 text-xs">
                    {p ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <Badge tone={p.versionStatus.support === "supported" ? "green" : p.versionStatus.support === "end_of_life" ? "red" : "slate"}>{p.versionStatus.support.replace(/_/g, " ")}</Badge>
                          <span className="text-slate-500">{p.category}</span>
                        </div>
                        <div className="text-slate-400">
                          {new Date(p.researchedAt).toLocaleDateString()} · {p.sources.length} source(s)
                          {p.sources[0] && <a href={p.sources[0].url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center text-honey-700 hover:underline">open <ExternalLink className="ml-0.5 size-3" /></a>}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">Researched on first design run</span>
                    )}
                  </td>
                  <td className="px-5 py-2">
                    {!readOnly && (
                      <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => ed.setItems((xs) => xs.filter((_, j) => j !== i))} title="Remove"><Trash2 className="size-4" /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {!readOnly && <SaveBar dirty={ed.dirty} busy={ed.busy} error={ed.error} saved={ed.saved} onSave={ed.doSave} />}
    </div>
  );
}
