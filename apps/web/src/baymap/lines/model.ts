// Pure diagram model and geometry engine: builds a serialisable DiagramModel from the layout and PageNetwork,
// computes lane offsets and rounded corner geometry for any drawn subset of lines, and locates points along lines.
// Never imports layout.json or @caltrip/data/diagram values — only types.
import type { Cell, Layout, NameSide } from "@caltrip/data/diagram";
import type { StationRank, SystemId } from "@caltrip/data/network";
import type { PageNetwork } from "../server";

/** User units per grid cell: the Lines size (8 px/cell) is 1:1 with the SVG viewBox (1360 × 1440). */
export const CELL = 8;
/** Centre-to-centre gap between parallel lines in a bundle, in user units (0.75 cell → 3 / 6 / 12 px on screen). */
export const LANE_GAP = 6;
/** Corner rounding setback in user units along each leg of a 45° or 90° bend. */
export const CORNER_RADIUS = 9.6;

export const SIZES = ["network", "lines", "stops"] as const;
export type DiagramSize = (typeof SIZES)[number];
export const SCALE: Record<DiagramSize, number> = { network: 0.5, lines: 1, stops: 2 };

export interface DiagramStation {
  id: string;
  system: SystemId;
  name: string;
  rank: StationRank;
  x: number;
  y: number;
  side: NameSide;
  /** The layout's hand-set most characters per line of the written name, where it sets one. */
  wrap?: number;
  lines: string[];
  change: SystemId[];
  join?: number;
  tie?: number;
}

export interface DiagramLine {
  id: string;
  system: SystemId;
  name: string;
  color: string;
  points: [number, number][];
  stops: { station: number; s: number }[];
  length: number;
  labels?: [number, number][];
}

export interface DiagramBundle {
  points: [number, number][];
  lines: string[];
  label?: [number, number];
}

export interface DiagramModel {
  width: number;
  height: number;
  stations: DiagramStation[];
  lines: DiagramLine[];
  /** Indexes into `stations`; `joins[i][0]` is the member whose name is written once. */
  joins: number[][];
  ties: { stations: [number, number]; via: [number, number][] }[];
  bundles: DiagramBundle[];
  water: [number, number][][];
  omitted: string[];
}

const EPS = 1e-4;
const SEG_MATCH_EPS = 0.5; // user units (0.0625 cell)

const cellToXY = (c: Cell): [number, number] => [c[0] * CELL, c[1] * CELL];
const dist2D = (a: [number, number], b: [number, number]): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Builds the serialisable DiagramModel from the hand-kept layout and the build's PageNetwork. */
export function buildDiagram(layout: Layout, n: PageNetwork): DiagramModel {
  const width = layout.grid.cols * CELL;
  const height = layout.grid.rows * CELL;

  // Map each station id to the line ids that stop there (in PageNetwork line order).
  const linesByStation = new Map<string, string[]>();
  for (const line of n.lines) {
    for (const stIdx of line.stops) {
      const st = n.stations[stIdx];
      if (!st) continue;
      let list = linesByStation.get(st.id);
      if (!list) {
        list = [];
        linesByStation.set(st.id, list);
      }
      if (!list.includes(line.id)) list.push(line.id);
    }
  }

  // Build stations array (only placed stations; omitted stations are listed in `omitted`).
  const stations: DiagramStation[] = [];
  const indexOf = new Map<string, number>();
  for (const st of n.stations) {
    const placed = layout.stations[st.id];
    if (!placed) continue;
    const [x, y] = cellToXY(placed.at);
    indexOf.set(st.id, stations.length);
    stations.push({
      id: st.id,
      system: st.system,
      name: st.name,
      rank: st.rank,
      x,
      y,
      side: placed.name,
      ...(placed.wrap ? { wrap: placed.wrap } : {}),
      lines: linesByStation.get(st.id) ?? [],
      change: [...st.change],
    });
  }

  // Joins: put the named member first so Diagram knows which name to write once.
  const joins: number[][] = [];
  for (const j of layout.joins) {
    const orderedIds = [j.name, ...j.stations.filter((id) => id !== j.name)];
    const idxs = orderedIds.map((id) => indexOf.get(id)).filter((i): i is number => i !== undefined);
    if (idxs.length < 2) continue;
    const joinIdx = joins.length;
    joins.push(idxs);
    for (const i of idxs) stations[i]!.join = joinIdx;
  }

  // Ties.
  const ties: DiagramModel["ties"] = [];
  for (const t of layout.ties) {
    const a = indexOf.get(t.stations[0]);
    const b = indexOf.get(t.stations[1]);
    if (a === undefined || b === undefined) continue;
    const tieIdx = ties.length;
    ties.push({
      stations: [a, b],
      via: (t.via ?? []).map(cellToXY),
    });
    if (stations[a]!.tie === undefined) stations[a]!.tie = tieIdx;
    if (stations[b]!.tie === undefined) stations[b]!.tie = tieIdx;
  }

  // Lines: resolve stop ids and bend cells into user-unit polylines with cumulative distances.
  const lines: DiagramLine[] = [];
  for (const l of n.lines) {
    const entry = layout.lines[l.id];
    if (!entry) continue;
    const points: [number, number][] = [];
    const stops: { station: number; s: number }[] = [];
    let s = 0;
    for (const item of entry.path) {
      let pt: [number, number];
      let stIdx: number | undefined;
      if (typeof item === "string") {
        stIdx = indexOf.get(item);
        if (stIdx === undefined) continue;
        const st = stations[stIdx]!;
        pt = [st.x, st.y];
      } else {
        pt = cellToXY(item);
      }
      if (points.length > 0) {
        s += dist2D(points[points.length - 1]!, pt);
      }
      points.push(pt);
      if (stIdx !== undefined) stops.push({ station: stIdx, s });
    }
    const labels = entry.labels?.map(cellToXY);
    lines.push({
      id: l.id,
      system: l.system,
      name: l.name,
      color: l.color,
      points,
      stops,
      length: s,
      ...(labels?.length ? { labels } : {}),
    });
  }

  const bundles: DiagramBundle[] = layout.bundles.map((b) => ({
    points: b.path.map(cellToXY),
    lines: [...b.lines],
    ...(b.label ? { label: cellToXY(b.label) } : {}),
  }));

  const water = layout.water.map((ring) => ring.map(cellToXY));
  const omitted = Object.keys(layout.omitted).sort();

  return { width, height, stations, lines, joins, ties, bundles, water, omitted };
}

/**
 * @caltrip/data/network's SYSTEM_DEFAULT_ON, restated: this module rides in the Lines view's lazy chunk, and a value
 * imported from the network module there would cut it out of the map's first-script chunks (lines/lines.tsx says why).
 * model.test.ts holds the two equal.
 */
export const DEFAULT_ON: Record<SystemId, boolean> = { caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false, sacrt: true };

/** The lines of every system switched on by default (Caltrain, BART, VTA, Muni). */
export function defaultDrawn(m: DiagramModel): Set<string> {
  return new Set(m.lines.filter((l) => DEFAULT_ON[l.system]).map((l) => l.id));
}

/** When every drawn line belongs to one system, returns that system; otherwise null. */
export function soloSystem(m: DiagramModel, drawn: ReadonlySet<string>): SystemId | null {
  let found: SystemId | null = null;
  for (const l of m.lines) {
    if (!drawn.has(l.id)) continue;
    if (found === null) found = l.system;
    else if (found !== l.system) return null;
  }
  return found;
}

/** Station centre coordinates in user units, or null if unknown. */
export function stationXY(m: DiagramModel, id: string): { x: number; y: number } | null {
  const st = m.stations.find((s) => s.id === id);
  return st ? { x: st.x, y: st.y } : null;
}

/** Checks whether centerline segment [a, b] lies on bundle segment [u, v] and returns orientation (+1 same, -1 opposite, 0 no). */
function segmentMatchDir(
  a: [number, number],
  b: [number, number],
  u: [number, number],
  v: [number, number],
): 1 | -1 | 0 {
  const dx = v[0] - u[0];
  const dy = v[1] - u[1];
  const len = Math.hypot(dx, dy);
  if (len < EPS) return 0;
  const ux = dx / len;
  const uy = dy / len;
  const sdx = b[0] - a[0];
  const sdy = b[1] - a[1];
  const slen = Math.hypot(sdx, sdy);
  if (slen < EPS) return 0;
  // Parallel check.
  if (Math.abs((sdx * uy - sdy * ux) / slen) > 0.02) return 0;
  // Collinear distance check.
  const da = Math.abs((a[0] - u[0]) * uy - (a[1] - u[1]) * ux);
  const db = Math.abs((b[0] - u[0]) * uy - (b[1] - u[1]) * ux);
  if (da > SEG_MATCH_EPS || db > SEG_MATCH_EPS) return 0;
  // Midpoint projection inside [u, v].
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const tm = (mx - u[0]) * ux + (my - u[1]) * uy;
  if (tm < -SEG_MATCH_EPS || tm > len + SEG_MATCH_EPS) return 0;
  const dot = (sdx * ux + sdy * uy) / slen;
  return dot >= 0 ? 1 : -1;
}

export interface SegmentLaneInfo {
  /** Signed offset along this segment's right normal (-uy, ux), in user units (for Lines/Stops/Solo). */
  offset: number;
  /** True when this segment belongs to a bundle with >= 2 drawn lines (replaced by trunk at non-solo `network`). */
  inTrunk: boolean;
  /** Index into `m.bundles`, or -1 when solo. */
  bundleIndex: number;
}

/** Determines each segment's lane offset and trunk membership for `line` given `drawn`. */
export function lineSegmentLanes(m: DiagramModel, line: DiagramLine, drawn: ReadonlySet<string>): SegmentLaneInfo[] {
  const result: SegmentLaneInfo[] = [];
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1]!;
    const b = line.points[i]!;
    let matched: SegmentLaneInfo = { offset: 0, inTrunk: false, bundleIndex: -1 };
    for (let bi = 0; bi < m.bundles.length; bi++) {
      const bundle = m.bundles[bi]!;
      if (!bundle.lines.includes(line.id)) continue;
      let dir: 1 | -1 | 0 = 0;
      for (let k = 1; k < bundle.points.length; k++) {
        dir = segmentMatchDir(a, b, bundle.points[k - 1]!, bundle.points[k]!);
        if (dir !== 0) break;
      }
      if (dir === 0) continue;
      const active = bundle.lines.filter((id) => drawn.has(id));
      const slot = bundleSlots(m, drawn)[bi]!.get(line.id);
      if (slot === undefined || active.length < 2) {
        matched = { offset: 0, inTrunk: false, bundleIndex: bi };
      } else {
        matched = { offset: slot * dir * LANE_GAP, inTrunk: true, bundleIndex: bi };
      }
      break;
    }
    result.push(matched);
  }
  return result;
}

const slotMemo = new WeakMap<DiagramModel, Map<string, Map<string, number>[]>>();

/**
 * Each bundle's lanes for `drawn`, in lane widths left (negative) to right of its path. A bundle's drawn lines sit
 * centred on it, except where they come straight on from a wider bundle as a contiguous run of its lanes and every
 * line that leaves turns off there: then they keep the lanes they had, so nothing jogs into a lane just vacated.
 */
export function bundleSlots(m: DiagramModel, drawn: ReadonlySet<string>): Map<string, number>[] {
  let byDrawn = slotMemo.get(m);
  if (!byDrawn) slotMemo.set(m, (byDrawn = new Map()));
  const key = drawnKey(drawn);
  const hit = byDrawn.get(key);
  if (hit) return hit;
  if (byDrawn.size > 32) byDrawn.clear();

  const same = (p: [number, number], q: [number, number]) => Math.abs(p[0] - q[0]) < EPS && Math.abs(p[1] - q[1]) < EPS;
  const unit = (p: [number, number], q: [number, number]): [number, number] => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  };
  const active = m.bundles.map((b) => b.lines.filter((id) => drawn.has(id)));
  const slots: (Map<string, number> | undefined)[] = m.bundles.map(() => undefined);
  const resolve = (ci: number, seen: Set<number>): Map<string, number> => {
    const done = slots[ci];
    if (done) return done;
    const c = m.bundles[ci]!;
    const lines = active[ci]!;
    let out = new Map(lines.map((id, i) => [id, i - (lines.length - 1) / 2]));
    seen.add(ci);
    for (let ai = 0; ai < m.bundles.length && lines.length >= 2; ai++) {
      const a = m.bundles[ai]!;
      const from = active[ai]!;
      if (ai === ci || seen.has(ai) || from.length <= lines.length) continue;
      const aEnd = a.points[a.points.length - 1]!;
      if (!same(aEnd, c.points[0]!)) continue;
      const da = unit(a.points[a.points.length - 2]!, aEnd);
      const dc = unit(c.points[0]!, c.points[1]!);
      if (Math.abs(da[0] - dc[0]) > 0.02 || Math.abs(da[1] - dc[1]) > 0.02) continue;
      const at = from.indexOf(lines[0]!);
      if (at < 0 || lines.some((id, i) => from[at + i] !== id)) continue;
      const leaversTurn = from
        .filter((id) => !lines.includes(id))
        .every((id) => {
          const pts = m.lines.find((l) => l.id === id)?.points ?? [];
          const k = pts.findIndex((p) => same(p, aEnd));
          if (k < 0 || k === pts.length - 1) return true;
          const d = unit(pts[k]!, pts[k + 1]!);
          return Math.abs(d[0] - da[0]) > 0.02 || Math.abs(d[1] - da[1]) > 0.02;
        });
      if (!leaversTurn) continue;
      const before = resolve(ai, seen);
      out = new Map(lines.map((id) => [id, before.get(id)!]));
      break;
    }
    slots[ci] = out;
    return out;
  };
  const result = m.bundles.map((_, i) => resolve(i, new Set()));
  byDrawn.set(key, result);
  return result;
}

export interface OffsetSegment {
  /** Offset start point in user units. */
  start: [number, number];
  /** Offset end point in user units. */
  end: [number, number];
  /** Cumulative centerline `s` at start and end. */
  s0: number;
  s1: number;
  /** True when a trunk replaces this segment at non-solo `network`. */
  inTrunk: boolean;
  bundleIndex: number;
  offset: number;
  /** Unit tangent along the segment. */
  ux: number;
  uy: number;
}

/** Memo of offset segments per model, per drawn set (by its sorted ids), per line and collapse flag. */
const segmentMemo = new WeakMap<DiagramModel, Map<string, Map<string, OffsetSegment[]>>>();

function drawnKey(drawn: ReadonlySet<string>): string {
  return [...drawn].sort().join("|");
}

/**
 * Exact mitered offset segments for `line` (see `computeOffsetSegments`), memoised per model and drawn set so the
 * drawing, its names and labels, and stage 4's per-frame `pointAt` share one computation. Treat the result as read-only.
 */
export function buildOffsetSegments(
  m: DiagramModel,
  line: DiagramLine,
  drawn: ReadonlySet<string>,
  collapseTrunks: boolean,
): OffsetSegment[] {
  let byDrawn = segmentMemo.get(m);
  if (!byDrawn) {
    byDrawn = new Map();
    segmentMemo.set(m, byDrawn);
  }
  const key = drawnKey(drawn);
  let byLine = byDrawn.get(key);
  if (!byLine) {
    if (byDrawn.size >= 32) byDrawn.clear();
    byLine = new Map();
    byDrawn.set(key, byLine);
  }
  const lineKey = `${line.id}|${collapseTrunks ? 1 : 0}`;
  let segs = byLine.get(lineKey);
  if (!segs) {
    segs = computeOffsetSegments(m, line, drawn, collapseTrunks);
    byLine.set(lineKey, segs);
  }
  return segs;
}

/** Computes exact mitered offset segments for `line`. When `collapseTrunks` is true, trunk offsets collapse to 0. */
function computeOffsetSegments(
  m: DiagramModel,
  line: DiagramLine,
  drawn: ReadonlySet<string>,
  collapseTrunks: boolean,
): OffsetSegment[] {
  const pts = line.points;
  const nSegs = pts.length - 1;
  if (nSegs <= 0) return [];
  const laneInfos = lineSegmentLanes(m, line, drawn);
  const dirs: { ux: number; uy: number; nx: number; ny: number; len: number; d: number }[] = [];
  for (let i = 0; i < nSegs; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const ux = len > EPS ? dx / len : 1;
    const uy = len > EPS ? dy / len : 0;
    const nx = -uy;
    const ny = ux;
    const info = laneInfos[i]!;
    const d = collapseTrunks && info.inTrunk ? 0 : info.offset;
    dirs.push({ ux, uy, nx, ny, len, d });
  }

  // Keep a straight solo segment aligned with its two collinear bundle neighbours when both carry the same offset
  // (e.g. BART Orange running straight up the East Bay between Lake Merritt and 12th St without a double jog).
  if (!collapseTrunks) {
    for (let i = 1; i < nSegs - 1; i++) {
      if (laneInfos[i]!.inTrunk) continue;
      const prev = dirs[i - 1]!;
      const curr = dirs[i]!;
      const next = dirs[i + 1]!;
      if (Math.abs(prev.d - next.d) > EPS || Math.abs(prev.d) < EPS) continue;
      const sameDirPrev = Math.abs(prev.ux - curr.ux) < 0.02 && Math.abs(prev.uy - curr.uy) < 0.02;
      const sameDirNext = Math.abs(next.ux - curr.ux) < 0.02 && Math.abs(next.uy - curr.uy) < 0.02;
      if (sameDirPrev && sameDirNext) curr.d = prev.d;
    }
  }

  // Compute start/end points for each segment, mitering cleanly at every interior bend.
  const starts: [number, number][] = [];
  const ends: [number, number][] = [];
  for (let i = 0; i < nSegs; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const { nx, ny, d } = dirs[i]!;
    starts.push([a[0] + nx * d, a[1] + ny * d]);
    ends.push([b[0] + nx * d, b[1] + ny * d]);
  }

  for (let i = 1; i < nSegs; i++) {
    const prev = dirs[i - 1]!;
    const curr = dirs[i]!;
    const cross = prev.ux * curr.uy - prev.uy * curr.ux;
    if (Math.abs(cross) > 0.02) {
      // Exact intersection of the two offset lines at vertex pts[i].
      const p = pts[i]!;
      const ax = p[0] + prev.nx * prev.d;
      const ay = p[1] + prev.ny * prev.d;
      const bx = p[0] + curr.nx * curr.d;
      const by = p[1] + curr.ny * curr.d;
      const t = ((bx - ax) * curr.uy - (by - ay) * curr.ux) / cross;
      const clampedT = Math.max(-3 * LANE_GAP, Math.min(3 * LANE_GAP, t));
      const mx = ax + clampedT * prev.ux;
      const my = ay + clampedT * prev.uy;
      ends[i - 1] = [mx, my];
      starts[i] = [mx, my];
    }
  }

  let s = 0;
  const segs: OffsetSegment[] = [];
  for (let i = 0; i < nSegs; i++) {
    const s0 = s;
    s += dirs[i]!.len;
    const info = laneInfos[i]!;
    segs.push({
      start: starts[i]!,
      end: ends[i]!,
      s0,
      s1: s,
      inTrunk: info.inTrunk,
      bundleIndex: info.bundleIndex,
      offset: dirs[i]!.d,
      ux: dirs[i]!.ux,
      uy: dirs[i]!.uy,
    });
  }
  return segs;
}

/** Formats a polyline of points into a smooth SVG `d` string with quadratic rounded bends. */
export function roundedPathD(points: [number, number][], radius = CORNER_RADIUS, closed = false): string {
  if (points.length < 2) return "";
  const fmt = (n: number) => String(Math.round(n * 100) / 100);
  if (closed && points.length >= 3) {
    const n = points.length;
    const cmds: string[] = [];
    for (let i = 0; i < n; i++) {
      const prev = points[(i - 1 + n) % n]!;
      const curr = points[i]!;
      const next = points[(i + 1) % n]!;
      const d1 = dist2D(prev, curr);
      const d2 = dist2D(curr, next);
      const r = Math.min(radius, d1 * 0.4, d2 * 0.4);
      const ax = curr[0] + ((prev[0] - curr[0]) / Math.max(EPS, d1)) * r;
      const ay = curr[1] + ((prev[1] - curr[1]) / Math.max(EPS, d1)) * r;
      const bx = curr[0] + ((next[0] - curr[0]) / Math.max(EPS, d2)) * r;
      const by = curr[1] + ((next[1] - curr[1]) / Math.max(EPS, d2)) * r;
      if (i === 0) cmds.push(`M${fmt(ax)} ${fmt(ay)}`);
      else cmds.push(`L${fmt(ax)} ${fmt(ay)}`);
      cmds.push(`Q${fmt(curr[0])} ${fmt(curr[1])} ${fmt(bx)} ${fmt(by)}`);
    }
    cmds.push("Z");
    return cmds.join(" ");
  }

  // Collapse collinear interior vertices so straight runs don't create degenerate Q commands.
  const clean: [number, number][] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (dist2D(clean[clean.length - 1]!, p) < EPS) continue;
    clean.push(p);
  }
  if (clean.length < 2) return "";
  const cmds: string[] = [`M${fmt(clean[0]![0])} ${fmt(clean[0]![1])}`];
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1]!;
    const curr = clean[i]!;
    const next = clean[i + 1]!;
    const d1 = dist2D(prev, curr);
    const d2 = dist2D(curr, next);
    const u1x = (curr[0] - prev[0]) / d1;
    const u1y = (curr[1] - prev[1]) / d1;
    const u2x = (next[0] - curr[0]) / d2;
    const u2y = (next[1] - curr[1]) / d2;
    const cross = Math.abs(u1x * u2y - u1y * u2x);
    if (cross < 0.02) {
      cmds.push(`L${fmt(curr[0])} ${fmt(curr[1])}`);
      continue;
    }
    const r = Math.min(radius, d1 * 0.4, d2 * 0.4);
    const ax = curr[0] - u1x * r;
    const ay = curr[1] - u1y * r;
    const bx = curr[0] + u2x * r;
    const by = curr[1] + u2y * r;
    cmds.push(`L${fmt(ax)} ${fmt(ay)} Q${fmt(curr[0])} ${fmt(curr[1])} ${fmt(bx)} ${fmt(by)}`);
  }
  const last = clean[clean.length - 1]!;
  cmds.push(`L${fmt(last[0])} ${fmt(last[1])}`);
  return cmds.join(" ");
}

/**
 * Splits a line's offset segments into contiguous path runs grouped by `inTrunk`, preserving
 * exact mitered corners across interior bends and tiny offset jogs at straight bundle transitions.
 */
export function buildLineRuns(
  m: DiagramModel,
  line: DiagramLine,
  drawn: ReadonlySet<string>,
): { inTrunk: boolean; points: [number, number][]; d: string }[] {
  const segs = buildOffsetSegments(m, line, drawn, false);
  if (!segs.length) return [];
  const runs: { inTrunk: boolean; points: [number, number][]; d: string }[] = [];
  let curInTrunk = segs[0]!.inTrunk;
  let pts: [number, number][] = [segs[0]!.start, segs[0]!.end];

  for (let i = 1; i < segs.length; i++) {
    const seg = segs[i]!;
    const prevEnd = pts[pts.length - 1]!;
    const gap = dist2D(prevEnd, seg.start);
    if (seg.inTrunk !== curInTrunk) {
      // Flush current run; if there's an offset step at the transition, connect right at the boundary.
      runs.push({ inTrunk: curInTrunk, points: pts, d: roundedPathD(pts) });
      curInTrunk = seg.inTrunk;
      pts = [seg.start, seg.end];
    } else if (gap > EPS) {
      // Straight bundle width change: add both endpoints so the stroke stays continuous inside the station bar.
      pts.push(seg.start, seg.end);
    } else {
      pts.push(seg.end);
    }
  }
  runs.push({ inTrunk: curInTrunk, points: pts, d: roundedPathD(pts) });
  return runs;
}

/** The four octilinear axes (a direction and its reverse): level, falling 45°, upright, rising 45°. */
const AXES: readonly [number, number][] = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
];

function axisOf(ux: number, uy: number): number {
  let best = 0;
  let bestDot = -1;
  for (let i = 0; i < AXES.length; i++) {
    const d = Math.abs(ux * AXES[i]![0] + uy * AXES[i]![1]);
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  }
  return best;
}

/**
 * The lane point(s) of station `stIdx` for every drawn line that stops there, read off the station's corridor: the
 * axis most of its lines run along through it. A line on that axis gives the point of its own lane level with the
 * station (two where its lane steps across there); a line that only turns there gives its rounded corner's vertex.
 * So the lanes of a straight run, or of a run that turns at the station, line up across it and one bar covers them.
 */
export function stationLanePoints(
  m: DiagramModel,
  stIdx: number,
  drawn: ReadonlySet<string>,
  collapseTrunks = false,
): [number, number][] {
  return stationLanes(m, stIdx, drawn, collapseTrunks).points;
}

function stationLanes(
  m: DiagramModel,
  stIdx: number,
  drawn: ReadonlySet<string>,
  collapseTrunks: boolean,
): { points: [number, number][]; corridor: number | null } {
  const st = m.stations[stIdx];
  if (!st) return { points: [], corridor: null };
  type Leg = { axis: number; pt: [number, number] };
  const stops: { legs: Leg[]; vertex: [number, number]; through: boolean }[] = [];
  const votes = [0, 0, 0, 0];
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const entries = line.stops.filter((x) => x.station === stIdx);
    if (!entries.length) continue;
    const segs = buildOffsetSegments(m, line, drawn, collapseTrunks);
    for (const stop of entries) {
      const legs: Leg[] = [];
      let vertex: [number, number] | null = null;
      for (const seg of segs) {
        if (seg.s1 - seg.s0 < EPS) continue;
        const atEnd = Math.abs(seg.s1 - stop.s) < 0.1;
        const atStart = Math.abs(seg.s0 - stop.s) < 0.1;
        const inside = !atEnd && !atStart && stop.s > seg.s0 && stop.s < seg.s1;
        if (!atEnd && !atStart && !inside) continue;
        legs.push({ axis: axisOf(seg.ux, seg.uy), pt: [st.x - seg.uy * seg.offset, st.y + seg.ux * seg.offset] });
        if (!vertex) {
          if (atEnd) vertex = seg.end;
          else if (atStart) vertex = seg.start;
          else {
            const t = (stop.s - seg.s0) / (seg.s1 - seg.s0);
            vertex = [seg.start[0] + (seg.end[0] - seg.start[0]) * t, seg.start[1] + (seg.end[1] - seg.start[1]) * t];
          }
        }
      }
      const through = legs.length >= 2 && legs.every((l) => l.axis === legs[0]!.axis);
      for (const l of legs) votes[l.axis]! += through ? 2 : 1;
      stops.push({ legs, vertex: vertex ?? [st.x, st.y], through });
    }
  }
  if (!stops.length) return { points: [], corridor: null };
  let corridor = 0;
  for (let i = 1; i < votes.length; i++) if (votes[i]! > votes[corridor]!) corridor = i;

  const points: [number, number][] = [];
  const push = (p: [number, number]) => {
    if (!points.some((q) => Math.abs(q[0] - p[0]) < 0.25 && Math.abs(q[1] - p[1]) < 0.25)) points.push(p);
  };
  for (const s of stops) {
    const onAxis = s.legs.filter((l) => l.axis === corridor);
    if (onAxis.length) for (const l of onAxis) push(l.pt);
    else push(s.vertex);
  }
  return { points, corridor };
}

/** A station's mark: one dot, or one bar on a level, upright or 45° axis across every drawn lane that stops there. */
export interface MarkGeometry {
  a: [number, number];
  b: [number, number];
  cx: number;
  cy: number;
}

/**
 * The mark of a station, or of a join's drawn members together: the octilinear axis across which the lanes spread
 * least sideways (across its corridor for one station), and the bar along it from the first lane to the last.
 */
export function markGeometry(
  m: DiagramModel,
  members: readonly number[],
  drawn: ReadonlySet<string>,
  collapseTrunks = false,
): MarkGeometry {
  const pts: [number, number][] = [];
  let corridor: number | null = null;
  for (const idx of members) {
    const r = stationLanes(m, idx, drawn, collapseTrunks);
    if (r.points.length) pts.push(...r.points);
    else pts.push([m.stations[idx]!.x, m.stations[idx]!.y]);
    if (corridor === null) corridor = r.corridor;
  }
  const first = m.stations[members[0]!]!;
  if (pts.length <= 1) {
    const [x, y] = pts[0] ?? [first.x, first.y];
    return { a: [x, y], b: [x, y], cx: x, cy: y };
  }
  const across = corridor === null ? 0 : (corridor + 2) % 4;
  const ox = pts[0]![0];
  const oy = pts[0]![1];
  let best: { axis: number; spread: number } | null = null;
  for (const axis of [across, 0, 1, 2, 3]) {
    const [ax, ay] = AXES[axis]!;
    let qmin = Infinity;
    let qmax = -Infinity;
    for (const [px, py] of pts) {
      const q = -(px - ox) * ay + (py - oy) * ax;
      qmin = Math.min(qmin, q);
      qmax = Math.max(qmax, q);
    }
    const spread = qmax - qmin;
    if (!best || spread < best.spread - 0.5) best = { axis, spread };
  }
  const [ax, ay] = AXES[best!.axis]!;
  let tmin = Infinity;
  let tmax = -Infinity;
  let qmin = Infinity;
  let qmax = -Infinity;
  for (const [px, py] of pts) {
    const t = (px - ox) * ax + (py - oy) * ay;
    const q = -(px - ox) * ay + (py - oy) * ax;
    tmin = Math.min(tmin, t);
    tmax = Math.max(tmax, t);
    qmin = Math.min(qmin, q);
    qmax = Math.max(qmax, q);
  }
  const qc = (qmin + qmax) / 2;
  const at = (t: number): [number, number] => [ox + ax * t - ay * qc, oy + ay * t + ax * qc];
  const a = at(tmin);
  const b = at(tmax);
  return { a, b, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 };
}

/**
 * A point `s` user units along a line, on its own lane for what is drawn; on its trunk at `network`
 * where there is one (unless that system is drawn solo). `angle` is radians (`Math.atan2(dy, dx)`).
 * Returns null if `line` is not in the model or not in `drawn`.
 */
export function pointAt(
  m: DiagramModel,
  lineId: string,
  s: number,
  o: { drawn: ReadonlySet<string>; size: DiagramSize },
): { x: number; y: number; angle: number } | null {
  if (!o.drawn.has(lineId)) return null;
  const line = m.lines.find((l) => l.id === lineId);
  if (!line || line.points.length < 2) return null;

  const collapseTrunks = o.size === "network" && soloSystem(m, o.drawn) === null;
  const segs = buildOffsetSegments(m, line, o.drawn, collapseTrunks);
  if (!segs.length) return null;

  const clamped = Math.max(0, Math.min(line.length, s));
  let idx = segs.length - 1;
  for (let i = 0; i < segs.length; i++) {
    if (clamped <= segs[i]!.s1 + EPS) {
      idx = i;
      break;
    }
  }

  const seg = segs[idx]!;
  const segLen = dist2D(seg.start, seg.end);
  const sSpan = Math.max(EPS, seg.s1 - seg.s0);
  const localDist = ((clamped - seg.s0) / sSpan) * segLen;

  // Check whether this position falls inside a rounded quadratic corner at the start or end of `seg`.
  const prev = idx > 0 ? segs[idx - 1] : undefined;
  const next = idx + 1 < segs.length ? segs[idx + 1] : undefined;

  if (prev && dist2D(prev.end, seg.start) < EPS) {
    const prevLen = dist2D(prev.start, prev.end);
    const cross = Math.abs(prev.ux * seg.uy - prev.uy * seg.ux);
    if (cross > 0.02) {
      const r = Math.min(CORNER_RADIUS, prevLen * 0.4, segLen * 0.4);
      if (localDist < r && r > EPS) {
        // Second half of quadratic Bezier around vertex seg.start: t in [0.5, 1].
        const p0: [number, number] = [seg.start[0] - prev.ux * r, seg.start[1] - prev.uy * r];
        const p1: [number, number] = seg.start;
        const p2: [number, number] = [seg.start[0] + seg.ux * r, seg.start[1] + seg.uy * r];
        const t = 0.5 + 0.5 * (localDist / r);
        const mt = 1 - t;
        const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
        const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
        const dx = 2 * mt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
        const dy = 2 * mt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
        return { x, y, angle: Math.atan2(dy, dx) };
      }
    }
  }

  if (next && dist2D(seg.end, next.start) < EPS) {
    const nextLen = dist2D(next.start, next.end);
    const cross = Math.abs(seg.ux * next.uy - seg.uy * next.ux);
    if (cross > 0.02) {
      const r = Math.min(CORNER_RADIUS, segLen * 0.4, nextLen * 0.4);
      if (segLen - localDist < r && r > EPS) {
        // First half of quadratic Bezier around vertex seg.end: t in [0, 0.5].
        const p0: [number, number] = [seg.end[0] - seg.ux * r, seg.end[1] - seg.uy * r];
        const p1: [number, number] = seg.end;
        const p2: [number, number] = [seg.end[0] + next.ux * r, seg.end[1] + next.uy * r];
        const t = 0.5 * (1 - (segLen - localDist) / r);
        const mt = 1 - t;
        const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
        const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
        const dx = 2 * mt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
        const dy = 2 * mt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
        return { x, y, angle: Math.atan2(dy, dx) };
      }
    }
  }

  const frac = segLen > EPS ? localDist / segLen : 0;
  return {
    x: seg.start[0] + (seg.end[0] - seg.start[0]) * frac,
    y: seg.start[1] + (seg.end[1] - seg.start[1]) * frac,
    angle: Math.atan2(seg.uy, seg.ux),
  };
}
