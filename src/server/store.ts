/** Tiny JSON-file store. Good enough for a single-node deployment; swap for a DB later. */
import { promises as fs } from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  AgentEvent,
  Config,
  Project,
  StoredTechProfile,
  type CatalogEntry,
} from "../shared/schemas.js";
import { DEFAULT_CONFIG } from "./defaults.js";

const ROOT = path.resolve(process.env.BUZZIN_DATA ?? "data");
const dir = (...p: string[]) => path.join(ROOT, ...p);

async function ensureDirs() {
  await Promise.all(["projects", "events", "profiles"].map((d) => fs.mkdir(dir(d), { recursive: true })));
}
const ready = ensureDirs();

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
async function writeJson(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}
const safeId = (id: string) => {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new HttpError(400, "Invalid id");
  return id;
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ── config ──
export async function getConfig(): Promise<Config> {
  await ready;
  const c = await readJson<Config>(dir("config.json"));
  if (!c) {
    await writeJson(dir("config.json"), DEFAULT_CONFIG);
    return structuredClone(DEFAULT_CONFIG);
  }
  return Config.parse(c);
}
export async function saveConfig(c: Config) {
  await ready;
  await writeJson(dir("config.json"), Config.parse(c));
}

// ── projects (mutations serialised per project) ──
const locks = new Map<string, Promise<unknown>>();

export async function listProjects(): Promise<Project[]> {
  await ready;
  const files = (await fs.readdir(dir("projects"))).filter((f) => f.endsWith(".json"));
  const all = await Promise.all(files.map((f) => readJson<Project>(dir("projects", f))));
  return all.filter((p): p is Project => !!p).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getProject(id: string): Promise<Project> {
  await ready;
  const p = await readJson<Project>(dir("projects", `${safeId(id)}.json`));
  if (!p) throw new HttpError(404, "Project not found");
  return Project.parse(p);
}
export async function createProject(p: Project) {
  await ready;
  await writeJson(dir("projects", `${safeId(p.id)}.json`), Project.parse(p));
}
export function updateProject(id: string, fn: (p: Project) => void | Promise<void>): Promise<Project> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const p = await getProject(id);
    await fn(p);
    p.updatedAt = new Date().toISOString();
    await writeJson(dir("projects", `${safeId(id)}.json`), Project.parse(p));
    return p;
  });
  locks.set(id, next);
  return next;
}
export async function deleteProject(id: string) {
  await fs.rm(dir("projects", `${safeId(id)}.json`), { force: true });
  await fs.rm(dir("events", `${safeId(id)}.jsonl`), { force: true });
}

// ── tech profiles (cache keyed by catalog id + version) ──
const profileFile = (e: Pick<CatalogEntry, "id" | "version">) =>
  dir("profiles", `${safeId(e.id)}@${e.version.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
export async function getProfile(e: CatalogEntry): Promise<StoredTechProfile | null> {
  await ready;
  const p = await readJson<StoredTechProfile>(profileFile(e));
  return p ? StoredTechProfile.parse(p) : null;
}
export async function saveProfile(e: CatalogEntry, p: StoredTechProfile) {
  await ready;
  await writeJson(profileFile(e), p);
}
export async function listProfiles(): Promise<StoredTechProfile[]> {
  await ready;
  const files = (await fs.readdir(dir("profiles"))).filter((f) => f.endsWith(".json"));
  return (await Promise.all(files.map((f) => readJson<StoredTechProfile>(dir("profiles", f))))).filter(
    (p): p is StoredTechProfile => !!p,
  );
}

// ── agent activity events (append-only log + live bus for SSE) ──
export const bus = new EventEmitter();
bus.setMaxListeners(200);

export function emitEvent(projectId: string, agent: string, type: AgentEvent["type"], message: string) {
  const ev: AgentEvent = { ts: new Date().toISOString(), agent, type, message };
  bus.emit(projectId, ev);
  void fs.appendFile(dir("events", `${safeId(projectId)}.jsonl`), JSON.stringify(ev) + "\n").catch(() => {});
}
export async function getEvents(projectId: string, limit = 400): Promise<AgentEvent[]> {
  try {
    const raw = await fs.readFile(dir("events", `${safeId(projectId)}.jsonl`), "utf8");
    return raw
      .trim()
      .split("\n")
      .filter(Boolean)
      .slice(-limit)
      .map((l) => AgentEvent.parse(JSON.parse(l)));
  } catch {
    return [];
  }
}
