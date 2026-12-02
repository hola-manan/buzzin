import {
  Activity, Cog, Database, Globe, HardDrive, KeyRound, Monitor, Plug, Router, Search, Server, Sparkles, User, Waypoints, Workflow, Zap,
  type LucideIcon,
} from "lucide-react";
import type { DiagramNode } from "../../shared/schemas";

export type Kind = DiagramNode["kind"];

export const KIND_META: Record<Kind, { label: string; color: string; Icon: LucideIcon }> = {
  actor: { label: "User / actor", color: "#0f172a", Icon: User },
  frontend: { label: "Front-end", color: "#4f46e5", Icon: Monitor },
  gateway: { label: "API gateway", color: "#0284c7", Icon: Router },
  identity: { label: "Identity", color: "#7c3aed", Icon: KeyRound },
  service: { label: "Service", color: "#2563eb", Icon: Server },
  worker: { label: "Worker", color: "#3b82f6", Icon: Cog },
  workflow: { label: "Workflow", color: "#d97706", Icon: Workflow },
  integration: { label: "Integration", color: "#0d9488", Icon: Plug },
  ai: { label: "AI", color: "#db2777", Icon: Sparkles },
  messaging: { label: "Messaging", color: "#ea580c", Icon: Waypoints },
  database: { label: "Database", color: "#059669", Icon: Database },
  cache: { label: "Cache", color: "#dc2626", Icon: Zap },
  storage: { label: "Object storage", color: "#65a30d", Icon: HardDrive },
  search: { label: "Search", color: "#ca8a04", Icon: Search },
  observability: { label: "Observability", color: "#64748b", Icon: Activity },
  external: { label: "External system", color: "#475569", Icon: Globe },
};
