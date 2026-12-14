// Pure diagram model and geometry engine: builds a serialisable DiagramModel from the layout and PageNetwork,
// computes lane offsets and rounded corner geometry for any drawn subset of lines, and locates points along lines.
// Never imports layout.json or @caltrip/data/diagram values — only types.
import type { Cell, Layout, NameSide } from "@caltrip/data/diagram";
import { SYSTEM_DEFAULT_ON, type StationRank, type SystemId } from "@caltrip/data/network";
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

/** The lines of every system switched on by default (Caltrain, BART, VTA, Muni). */
export function defaultDrawn(m: DiagramModel): Set<string> {
  return new Set(m.lines.filter((l) => SYSTEM_DEFAULT_ON[l.system]).map((l) => l.id));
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
      const idx = active.indexOf(line.id);
      if (idx < 0 || active.length < 2) {
        matched = { offset: 0, inTrunk: false, bundleIndex: bi };
      } else {
        const slot = idx - (active.length - 1) / 2;
        matched = { offset: slot * dir * LANE_GAP, inTrunk: true, bundleIndex: bi };
      }
      break;
    }
    result.push(matched);
  }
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

/** Computes exact mitered offset segments for `line`. When `collapseTrunks` is true, trunk offsets collapse to 0. */
export function buildOffsetSegments(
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

/**
 * Computes the lane point(s) for station `stIdx` across all drawn lines that stop there.
 * Returns one point per stopping line (at `lines`/`stops`/`solo` offsets).
 */
export function stationLanePoints(
  m: DiagramModel,
  stIdx: number,
  drawn: ReadonlySet<string>,
  collapseTrunks = false,
): [number, number][] {
  const st = m.stations[stIdx];
  if (!st) return [];
  const out: [number, number][] = [];
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const stopEntries = line.stops.filter((x) => x.station === stIdx);
    if (!stopEntries.length) continue;
    const segs = buildOffsetSegments(m, line, drawn, collapseTrunks);
    if (!segs.length) {
      out.push([st.x, st.y]);
      continue;
    }
    for (const stop of stopEntries) {
      // Find the segment starting or ending at this stop (or containing stop.s).
      let pt: [number, number] | null = null;
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i]!;
        if (Math.abs(seg.s0 - stop.s) < 0.1) {
          pt = seg.start;
          break;
        }
        if (Math.abs(seg.s1 - stop.s) < 0.1) {
          pt = seg.end;
          break;
        }
        if (stop.s > seg.s0 && stop.s < seg.s1) {
          const t = (stop.s - seg.s0) / Math.max(EPS, seg.s1 - seg.s0);
          pt = [seg.start[0] + (seg.end[0] - seg.start[0]) * t, seg.start[1] + (seg.end[1] - seg.start[1]) * t];
          break;
        }
      }
      out.push(pt ?? [st.x, st.y]);
    }
  }
  return out;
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
