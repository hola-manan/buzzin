/**
 * Deterministic layout for the architecture graph using ELK (layered, orthogonal routing).
 * Zones are compound nodes pinned to left→right tiers via partitioning.
 */
import ELK from "elkjs/lib/elk.bundled.js";
import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import type { DiagramGraph, DiagramNode } from "../../shared/schemas";

export const FONT = "Inter, 'Helvetica Neue', Arial, sans-serif";
const elk = new ELK();

export interface Box { x: number; y: number; w: number; h: number }
export interface LaidZone extends Box { id: string; label: string }
export interface LaidNode extends Box { node: DiagramNode; label: string; tech: string | null }
export interface LaidEdge {
  id: string;
  from: string;
  to: string;
  style: "sync" | "async";
  points: { x: number; y: number }[];
  label: (Box & { text: string }) | null;
}
export interface Layout { direction: Direction; width: number; height: number; zones: LaidZone[]; nodes: LaidNode[]; edges: LaidEdge[] }

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
export const labelWidth = (text: string) => Math.ceil(text.length * 6.1 + 16);

function nodeSize(n: DiagramNode) {
  if (n.kind === "actor") return { w: Math.min(220, Math.max(150, 58 + n.label.length * 7.2)), h: 52 };
  const w = Math.max(n.label.length * 7.3, (n.tech ?? "").length * 6.3) + 66;
  return { w: Math.min(268, Math.max(188, Math.ceil(w))), h: 62 };
}

export type Direction = "RIGHT" | "DOWN";

export async function layoutGraph(g: DiagramGraph, direction: Direction = "RIGHT"): Promise<Layout> {
  const sizes = new Map(g.nodes.map((n) => [n.id, nodeSize(n)]));
  const root: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.partitioning.activate": "true",
      "elk.layered.spacing.nodeNodeBetweenLayers": direction === "DOWN" ? "48" : "60",
      "elk.spacing.nodeNode": "26",
      "elk.layered.spacing.edgeNodeBetweenLayers": "22",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "12",
      "elk.spacing.edgeEdge": "12",
      "elk.spacing.edgeNode": "20",
      "elk.spacing.edgeLabel": "4",
      "elk.spacing.componentComponent": "40",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.edgeLabels.inline": "false",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: g.zones.map((z) => ({
      id: `zone:${z.id}`,
      layoutOptions: {
        "elk.partitioning.partition": String(z.order),
        "elk.padding": "[top=46,left=22,bottom=22,right=22]",
      },
      children: g.nodes
        .filter((n) => n.zoneId === z.id)
        .map((n) => ({ id: n.id, width: sizes.get(n.id)!.w, height: sizes.get(n.id)!.h })),
    })),
    edges: g.edges.map(
      (e): ElkExtendedEdge => ({
        id: e.id,
        sources: [e.from],
        targets: [e.to],
        labels: e.label ? [{ id: `${e.id}:label`, text: e.label, width: labelWidth(e.label), height: 18 }] : [],
      }),
    ),
  };

  const out = await elk.layout(root);

  // absolute offsets of every container (edge coordinates are relative to edge.container)
  const offsets = new Map<string, { x: number; y: number }>([["root", { x: 0, y: 0 }]]);
  const zones: LaidZone[] = [];
  const nodes: LaidNode[] = [];
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  for (const z of out.children ?? []) {
    const zx = z.x ?? 0, zy = z.y ?? 0;
    offsets.set(z.id, { x: zx, y: zy });
    const meta = g.zones.find((x) => `zone:${x.id}` === z.id)!;
    zones.push({ id: meta.id, label: meta.label, x: zx, y: zy, w: z.width ?? 0, h: z.height ?? 0 });
    for (const c of z.children ?? []) {
      const n = byId.get(c.id)!;
      offsets.set(c.id, { x: zx + (c.x ?? 0), y: zy + (c.y ?? 0) });
      nodes.push({
        node: n,
        x: zx + (c.x ?? 0),
        y: zy + (c.y ?? 0),
        w: c.width ?? 0,
        h: c.height ?? 0,
        label: truncate(n.label, 30),
        tech: n.tech ? truncate(n.tech, 34) : null,
      });
    }
  }

  const edges: LaidEdge[] = (out.edges ?? []).map((e) => {
    const src = g.edges.find((x) => x.id === e.id)!;
    const container = (e as ElkExtendedEdge & { container?: string }).container ?? "root";
    const off = offsets.get(container) ?? { x: 0, y: 0 };
    const s = e.sections?.[0];
    const points = s ? [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((p) => ({ x: p.x + off.x, y: p.y + off.y })) : [];
    const l = e.labels?.[0];
    return {
      id: src.id,
      from: src.from,
      to: src.to,
      style: src.style,
      points,
      label: l ? { text: l.text ?? "", x: (l.x ?? 0) + off.x, y: (l.y ?? 0) + off.y, w: l.width ?? 0, h: l.height ?? 0 } : null,
    };
  });

  return { direction, width: out.width ?? 0, height: out.height ?? 0, zones, nodes, edges };
}

/** Lay out both ways and keep the one whose shape best fits the target aspect ratio (w/h). */
export async function bestLayout(g: DiagramGraph, targetRatio: number): Promise<{ best: Layout; both: Record<Direction, Layout> }> {
  const [right, down] = await Promise.all([layoutGraph(g, "RIGHT"), layoutGraph(g, "DOWN")]);
  const score = (l: Layout) => Math.abs(Math.log(l.width / l.height / targetRatio));
  return { best: score(right) <= score(down) ? right : down, both: { RIGHT: right, DOWN: down } };
}

/** Orthogonal polyline → path with rounded corners. */
export function roundedPath(pts: { x: number; y: number }[], r = 8): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y), d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    const a = { x: p1.x - ((p1.x - p0.x) / d1) * rr, y: p1.y - ((p1.y - p0.y) / d1) * rr };
    const b = { x: p1.x + ((p2.x - p1.x) / d2) * rr, y: p1.y + ((p2.y - p1.y) / d2) * rr };
    d += ` L ${a.x} ${a.y} Q ${p1.x} ${p1.y} ${b.x} ${b.y}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L ${last.x} ${last.y}`;
}
