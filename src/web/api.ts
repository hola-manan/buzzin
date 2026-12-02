import type { AgentEvent, Config, Project, StageStatus, StoredTechProfile } from "../shared/schemas";

export type ProjectWithRun = Project & { running: boolean };
export type ProjectSummary = { id: string; name: string; updatedAt: string; stages: Record<"process" | "design" | "diagram", StageStatus> };
export type Role = "business" | "architect";

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? res.statusText);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  meta: () => req<{ mock: boolean; model: string }>("GET", "/api/meta"),
  sample: () => req<{ name: string; text: string }>("GET", "/api/sample"),
  config: () => req<Config>("GET", "/api/config"),
  saveChecklist: (c: Config["checklist"]) => req<Config>("PUT", "/api/config/checklist", c),
  saveCatalog: (c: Config["catalog"]) => req<Config>("PUT", "/api/config/catalog", c),
  profiles: () => req<StoredTechProfile[]>("GET", "/api/profiles"),
  projects: () => req<ProjectSummary[]>("GET", "/api/projects"),
  project: (id: string) => req<ProjectWithRun>("GET", `/api/projects/${id}`),
  createProject: (name: string, processText: string) => req<Project>("POST", "/api/projects", { name, processText }),
  patchProject: (id: string, patch: { name?: string; processText?: string }) => req<Project>("PATCH", `/api/projects/${id}`, patch),
  deleteProject: (id: string) => req<void>("DELETE", `/api/projects/${id}`),
  saveAnswers: (id: string, answers: Record<string, string>) => req<Project>("PUT", `/api/projects/${id}/answers`, { answers }),
  run: (id: string, stage: "process" | "design" | "diagram", opts: { feedback?: string | null; refreshResearch?: boolean } = {}) =>
    req<{ ok: true }>("POST", `/api/projects/${id}/${stage}/run`, opts),
  approve: (id: string, stage: "process" | "design" | "diagram") => req<Project>("POST", `/api/projects/${id}/${stage}/approve`),
  events: (id: string, onEvent: (e: AgentEvent) => void) => {
    const es = new EventSource(`/api/projects/${id}/events`);
    es.onmessage = (m) => onEvent(JSON.parse(m.data));
    return () => es.close();
  },
};
