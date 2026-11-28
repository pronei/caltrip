// The network as the map page needs it, at build time: the lines and stations of every system without the feed's
// ids and stop lists, which side of Caltrain each line runs on, and a thinned copy for the first-paint SVG.
// Server-only: it imports the whole network file, so only Astro frontmatter and /map/network.json may import it.
import raw from "@caltrip/data/generated/network.json";
import { SYSTEM_DEFAULT_ON, SYSTEMS, type Network, type SystemId } from "@caltrip/data/network";
import type { LngLat } from "../map/model";
import { RING, type Extents } from "./camera";

export interface PageLine {
  id: string;
  system: SystemId;
  name: string;
  color: string;
  shape: LngLat[];
  side: -1 | 0 | 1;
  /** The network file's length of `shape` (the live service's `alongM` is measured on the same shape). */
  lengthM: number;
}
export interface PageStation { id: string; system: SystemId; name: string; at: LngLat }
export interface PageNetwork {
  about: Network["about"];
  lines: PageLine[];
  stations: PageStation[];
  interchanges: Record<string, SystemId[]>;
  /** Systems with no lines in this week's data: their rows say so and can't be switched on. */
  empty: SystemId[];
}

const NETWORK = raw as unknown as Network;
/** Lines this close to Caltrain's are nudged off it in the near band. */
const BESIDE_METRES = 150;
const RAD = Math.PI / 180;
const SAMPLE_METRES = 25;

/** Metres east and north of `o`, near `o`. */
const local = (o: LngLat, p: LngLat): [number, number] => [(p[0] - o[0]) * RAD * Math.cos(o[1] * RAD) * 6371008.8, (p[1] - o[1]) * RAD * 6371008.8];

/**
 * Which side of `ref` (in its own direction) `line` lies on where the two come within 150 m: 1 right, -1 left, or 0
 * if they never do. Points every 25 m along `line` vote, so the side it runs along longest wins.
 */
export function sideOf(line: LngLat[], ref: LngLat[]): -1 | 0 | 1 {
  let votes = 0;
  const vote = (p: LngLat) => {
    let best = Infinity, cross = 0;
    for (let i = 1; i < ref.length; i++) {
      const [bx, by] = local(ref[i - 1], ref[i]), [px, py] = local(ref[i - 1], p);
      const len2 = bx * bx + by * by;
      const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
      const d = Math.hypot(px - bx * t, py - by * t);
      if (d < best) (best = d), (cross = bx * py - by * px);
    }
    if (best <= BESIDE_METRES && cross) votes += cross < 0 ? 1 : -1;
  };
  line.forEach((p, i) => {
    if (i === 0) return vote(p);
    const [dx, dy] = local(line[i - 1], p);
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SAMPLE_METRES));
    for (let k = 1; k <= steps; k++) vote([line[i - 1][0] + ((p[0] - line[i - 1][0]) * k) / steps, line[i - 1][1] + ((p[1] - line[i - 1][1]) * k) / steps]);
  });
  return votes > 0 ? 1 : votes < 0 ? -1 : 0;
}

/** The page's network from the weekly file: no route or stop ids, no stop lists. */
export function pageNetworkFrom(n: Network): PageNetwork {
  const caltrain = n.systems.find((s) => s.id === "caltrain")?.lines[0]?.shape as LngLat[] | undefined;
  const lines: PageLine[] = [];
  const stations: PageStation[] = [];
  for (const s of n.systems) {
    for (const l of s.lines) {
      const shape = l.shape as LngLat[];
      // `side` is where to nudge the line in its own direction: away from Caltrain, so the opposite of the side
      // Caltrain lies on, seen from this line.
      const side = s.id === "caltrain" || !caltrain ? 0 : ((-sideOf(caltrain, shape) || 0) as -1 | 0 | 1);
      lines.push({ id: l.id, system: s.id, name: l.name, color: l.color, shape, side, lengthM: l.lengthM });
    }
    for (const st of s.stations) stations.push({ id: st.id, system: s.id, name: st.name, at: [st.lon, st.lat] });
  }
  const withLines = new Set(lines.map((l) => l.system));
  return { about: n.about, lines, stations, interchanges: n.interchanges, empty: SYSTEMS.filter((id) => !withLines.has(id)) };
}

let cached: PageNetwork | null = null;
/** What /map/network.json serves. */
export function pageNetwork(): PageNetwork {
  return (cached ??= pageNetworkFrom(NETWORK));
}

/** Caltrain station id → the systems a rider can change to there. Small: passed to the island as a prop. */
export function interchanges(): Record<string, SystemId[]> {
  return NETWORK.interchanges;
}

/** Systems with no lines this week. */
export function emptySystems(): SystemId[] {
  return pageNetwork().empty;
}

const MAX_PREVIEW_POINTS = 60;
/** Every on-at-first system's lines but Caltrain's (the preview draws that from the corridor), each thinned to 60 points. */
export function previewLines(): { system: SystemId; d: LngLat[] }[] {
  return pageNetwork()
    .lines.filter((l) => l.system !== "caltrain" && SYSTEM_DEFAULT_ON[l.system])
    .map((l) => {
      const n = l.shape.length;
      const keep = n <= MAX_PREVIEW_POINTS ? l.shape : Array.from({ length: MAX_PREVIEW_POINTS }, (_, i) => l.shape[Math.round((i * (n - 1)) / (MAX_PREVIEW_POINTS - 1))]);
      return { system: l.system, d: keep.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as LngLat) };
    });
}

/** The part of segment a→b inside RING (Liang–Barsky), or null. */
function clipToRing(a: LngLat, b: LngLat): [LngLat, LngLat] | null {
  const [[w, sth], [e, n]] = RING;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a[0] - w], [dx, e - a[0]], [-dy, a[1] - sth], [dy, n - a[1]]] as const) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

/** The convex hull of points (Andrew's monotone chain), anticlockwise, no repeats. */
export function hull(points: LngLat[]): LngLat[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: LngLat, a: LngLat, b: LngLat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: LngLat[] = [], upper: LngLat[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * Each system's lines inside the ring of the Bay, as the convex hull of their clipped shapes (a few dozen points,
 * rounded to about 10 m): what Bay frames for that system, at build time, so the first paint and the map agree
 * before the network file loads. A hull, not a box, so a phone's turned framing fits the lines, not a box's corners.
 */
export function ringExtents(n: PageNetwork = pageNetwork()): Extents {
  const pts: Partial<Record<SystemId, LngLat[]>> = {};
  for (const l of n.lines) {
    for (let i = 1; i < l.shape.length; i++) {
      const seg = clipToRing(l.shape[i - 1], l.shape[i]);
      if (seg) (pts[l.system] ??= []).push(...seg);
    }
  }
  const out: Extents = {};
  for (const id of SYSTEMS) {
    const p = pts[id];
    if (p?.length) out[id] = hull(p).map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as LngLat);
  }
  return out;
}
