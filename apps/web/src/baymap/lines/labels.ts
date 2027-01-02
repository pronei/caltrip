// Where the Lines diagram writes its line names, trunk names, end chips and stop counts: each is placed where it
// overlaps no station name, mark, stroke, tie or other label at every size it shows, judged from estimated boxes.
import type { SystemId } from "@caltrip/data/network";
import { lineShort, systemWord } from "./lineName";
import type { Mark } from "./marks";
import {
  buildOffsetSegments,
  bundleSlots,
  LANE_GAP,
  SCALE,
  SIZES,
  soloSystem,
  type DiagramLine,
  type DiagramModel,
  type DiagramSize,
} from "./model";
import { nameBox, nameShows, showsAtSize, type PlacedName } from "./names";

/** Line names, end chips and counts are authored in label px; one label px is this many user units at each size. */
export const LABEL_SCALE: Record<DiagramSize, number> = { network: 1.82, lines: 1, stops: 0.5 };

/**
 * A line name's height (11px text) and the gap from its stroke's centre to its own centre, in label px: wide enough
 * that a name can run beside its line past a stop's ring.
 */
const LABEL_H = 11;
const LABEL_GAP = 14;
/** End chip height in label px. */
export const CHIP_H = 15;
/** Space kept clear around every label, in screen px. */
const PAD_PX = 1.5;
/** Extra breathing room a line, bundle or trunk label keeps from station names when room allows, in screen px. */
const NAME_GAP_PX = 14;

type Pt = [number, number];
type Quad = Pt[];

export type LabelPart =
  | { kind: "sys"; text: string; x: number; w: number }
  | { kind: "swatch"; line: string; x: number; w: number }
  | { kind: "line"; line: string; text: string; x: number; w: number };

export interface PlacedLabel {
  key: string;
  kind: "line" | "bundle" | "trunk";
  system: SystemId;
  /** The lines it names. */
  lines: string[];
  parts: LabelPart[];
  /** Width in label px. */
  width: number;
  /** Anchor on the stroke's (or bundle's) centre line, user units, and the text's angle in degrees. */
  x: number;
  y: number;
  deg: number;
  /** Across the stroke, in the label's own frame (+ is below the text): user units to the bundle's outer lane... */
  shift: number;
  /** ...then label px from there to the text's centre. */
  gap: number;
  /** The sizes it shows at. */
  at: DiagramSize[];
}

export interface PlacedEnd {
  key: string;
  /** The written station name the chips sit beside: a terminus's, or one of the line's stations' where nothing else names it. */
  nameId: string;
  lines: DiagramLine[];
  widths: number[];
  /** The name's anchor, user units. */
  ax: number;
  ay: number;
  /** The chip row's left edge and centre line, label px from the anchor. */
  dx: number;
  dy: number;
  at: DiagramSize[];
}

export interface PlacedCount {
  key: string;
  line: string;
  x: number;
  y: number;
  text: string;
  anchor: "start" | "middle" | "end";
  at: DiagramSize[];
}

export interface Placement {
  labels: PlacedLabel[];
  ends: PlacedEnd[];
  counts: PlacedCount[];
  /** Drawn lines no visible label names at a size (none, when everything found room). */
  unnamed: Record<DiagramSize, string[]>;
  /** Ends and counts that found no clear place and are left out. */
  dropped: string[];
}

// ---------------------------------------------------------------- text widths

/** Archivo at 11px: a conservative width estimate in px (semibold, or extra bold for the system's word). */
export function labelTextPx(text: string, heavy: boolean): number {
  let ems = 0;
  for (const ch of text) {
    if (ch === " ") ems += 0.27;
    else if ("ilI1j.,'|:;!()".includes(ch)) ems += 0.3;
    else if ("ftr".includes(ch)) ems += 0.4;
    else if ("MWmw@&%".includes(ch)) ems += 0.86;
    else if (ch >= "A" && ch <= "Z") ems += 0.7;
    else if (ch >= "0" && ch <= "9") ems += 0.6;
    else ems += 0.58;
  }
  return ems * 11 * (heavy ? 1.1 : 1.02);
}

/** Overpass Mono at 10px, tabular: 0.6em a character, kept a little wide. */
function countTextPx(text: string): number {
  return text.length * 6.3;
}

/** An end chip's width in label px for a line's short name. */
export function chipWidth(line: DiagramLine): number {
  return Math.max(26, labelTextPx(lineShort(line), true) * (10.5 / 11) + 22);
}

/** The words of a line name, trunk name or bundle name, laid out from x = 0 in label px. */
export function labelParts(system: SystemId, lines: DiagramLine[], trunk: boolean): { parts: LabelPart[]; width: number } {
  const parts: LabelPart[] = [];
  let x = 0;
  const sys = systemWord(system);
  if (sys && (system !== "caltrain" || lines.length === 1)) {
    const w = labelTextPx(sys, true) + 5;
    parts.push({ kind: "sys", text: sys, x, w });
    x += w;
  }
  if (system !== "caltrain" && !(system === "ferry" && trunk)) {
    for (const line of lines) {
      if (!trunk) {
        parts.push({ kind: "swatch", line: line.id, x, w: 12 });
        x += 12;
      }
      const text = lineShort(line);
      const w = labelTextPx(text, false) + 5;
      parts.push({ kind: "line", line: line.id, text, x, w });
      x += w;
    }
  }
  return { parts, width: Math.max(0, x - 5) };
}

// ---------------------------------------------------------------- geometry

function rectQuad(x0: number, y0: number, x1: number, y1: number): Quad {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** A rectangle around segment a→b, `hw` either side and `ext` past each end. */
function segQuad(a: Pt, b: Pt, hw: number, ext: number): Quad {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return rectQuad(a[0] - hw, a[1] - hw, a[0] + hw, a[1] + hw);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * hw;
  const ny = ux * hw;
  const ax = a[0] - ux * ext;
  const ay = a[1] - uy * ext;
  const bx = b[0] + ux * ext;
  const by = b[1] + uy * ext;
  return [
    [ax + nx, ay + ny],
    [bx + nx, by + ny],
    [bx - nx, by - ny],
    [ax - nx, ay - ny],
  ];
}

/** A box centred on c, half-length hl along (ux, uy) and half-height hh across it. */
function boxQuad(cx: number, cy: number, ux: number, uy: number, hl: number, hh: number): Quad {
  const nx = -uy;
  const ny = ux;
  return [
    [cx - ux * hl - nx * hh, cy - uy * hl - ny * hh],
    [cx + ux * hl - nx * hh, cy + uy * hl - ny * hh],
    [cx + ux * hl + nx * hh, cy + uy * hl + ny * hh],
    [cx - ux * hl + nx * hh, cy - uy * hl + ny * hh],
  ];
}

function separated(a: Quad, b: Quad): boolean {
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = a[(i + 1) % a.length]!;
    const nx = q[1] - p[1];
    const ny = p[0] - q[0];
    if (Math.abs(nx) + Math.abs(ny) < 1e-9) continue;
    let amin = Infinity;
    let amax = -Infinity;
    for (const v of a) {
      const d = v[0] * nx + v[1] * ny;
      if (d < amin) amin = d;
      if (d > amax) amax = d;
    }
    let bmin = Infinity;
    let bmax = -Infinity;
    for (const v of b) {
      const d = v[0] * nx + v[1] * ny;
      if (d < bmin) bmin = d;
      if (d > bmax) bmax = d;
    }
    if (amax <= bmin || bmax <= amin) return true;
  }
  return false;
}

export function quadsOverlap(a: Quad, b: Quad): boolean {
  return !separated(a, b) && !separated(b, a);
}

function bounds(q: Quad): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of q) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/** The text's angle along a direction, kept readable: level, 45° either way, or upright reading upwards. */
export function readableAngle(dx: number, dy: number): number {
  let deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
  if (deg >= 90) deg -= 180;
  if (deg < -90) deg += 180;
  return deg;
}

// ---------------------------------------------------------------- what is drawn, as boxes

export interface Item {
  quad: Quad;
  kind: "name" | "mark" | "stroke" | "tie" | "label" | "end" | "count";
  id: string;
}

class Index {
  private readonly cell = 48;
  private readonly grid = new Map<number, Item[]>();
  readonly all: Item[] = [];

  add(item: Item) {
    this.all.push(item);
    const [x0, y0, x1, y1] = bounds(item.quad);
    for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
      for (let cy = Math.floor(y0 / this.cell); cy <= Math.floor(y1 / this.cell); cy++) {
        const key = (cx + 64) * 4096 + (cy + 64);
        let list = this.grid.get(key);
        if (!list) {
          list = [];
          this.grid.set(key, list);
        }
        list.push(item);
      }
    }
  }

  hit(q: Quad, ignore?: (it: Item) => boolean): Item | null {
    const [x0, y0, x1, y1] = bounds(q);
    const seen = new Set<Item>();
    for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
      for (let cy = Math.floor(y0 / this.cell); cy <= Math.floor(y1 / this.cell); cy++) {
        const list = this.grid.get((cx + 64) * 4096 + (cy + 64));
        if (!list) continue;
        for (const it of list) {
          if (seen.has(it)) continue;
          seen.add(it);
          if (ignore?.(it)) continue;
          if (quadsOverlap(q, it.quad)) return it;
        }
      }
    }
    return null;
  }
}

/** Half a stroke's drawn width with its casing, in user units, per system and size (Diagram.module.css). */
export function strokeHalf(system: SystemId, size: DiagramSize): number {
  const table: Record<DiagramSize, Record<SystemId, number>> = {
    network: { caltrain: 4, bart: 4, rail: 4, vta: 3, muni: 3, ferry: 1.5, sacrt: 3 },
    lines: { caltrain: 3, bart: 3, rail: 3, vta: 2.5, muni: 2.5, ferry: 1, sacrt: 2.5 },
    stops: { caltrain: 2, bart: 2, rail: 2, vta: 1.75, muni: 1.75, ferry: 0.625, sacrt: 1.75 },
  };
  return table[size][system];
}

function trunkHalf(system: SystemId): number {
  if (system === "ferry") return 1.5;
  return system === "muni" || system === "vta" ? 4.5 : 5.5;
}

/** Half a stop mark's outer ring, user units (Diagram.module.css › .stopOut and its variants). */
function markHalf(mk: Mark, size: DiagramSize): number {
  const table: Record<DiagramSize, [number, number, number]> = {
    network: [6, 7, 7.5],
    lines: [4.5, 5.5, 6.25],
    stops: [2.75, 3.25, 3.75],
  };
  const [plain, big, caltrain] = table[size];
  return mk.caltrainId ? caltrain : mk.big ? big : plain;
}

function tieHalf(size: DiagramSize): number {
  return size === "network" ? 3.5 : size === "stops" ? 1.75 : 2.5;
}

/** Whether Whole network draws trunks for this drawn set (several systems on). */
export function trunkMode(m: DiagramModel, drawn: ReadonlySet<string>): boolean {
  return soloSystem(m, drawn) === null;
}

/** The marks, strokes, ties and station names visible at `size`, as boxes in user units. */
export function drawnItems(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  size: DiagramSize,
  names: readonly PlacedName[],
  marks: readonly Mark[],
): Item[] {
  const out: Item[] = [];
  const collapse = size === "network" && trunkMode(m, drawn);
  for (const n of names) {
    if (!nameShows(n, size)) continue;
    const b = nameBox(n, size);
    out.push({ quad: rectQuad(b.x0, b.y0, b.x1, b.y1), kind: "name", id: n.id });
  }
  for (const mk of marks) {
    if (mk.isTick) {
      if (size === "network") {
        if (mk.system !== "caltrain") continue;
        out.push({ quad: segQuad(mk.tick![0], mk.tick![1], 1.25, 0), kind: "mark", id: mk.primaryId });
      } else if (size === "lines") {
        out.push({ quad: segQuad(mk.tick![0], mk.tick![1], 1, 0), kind: "mark", id: mk.primaryId });
      } else {
        out.push({ quad: segQuad(mk.lane.a, mk.lane.b, markHalf(mk, size), markHalf(mk, size)), kind: "mark", id: mk.primaryId });
      }
      continue;
    }
    const g = collapse ? mk.trunk : mk.lane;
    const h = markHalf(mk, size);
    out.push({ quad: segQuad(g.a, g.b, h, h), kind: "mark", id: mk.primaryId });
  }
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const hw = strokeHalf(line.system, size);
    for (const seg of buildOffsetSegments(m, line, drawn, collapse)) {
      if (collapse && seg.inTrunk) continue;
      out.push({ quad: segQuad(seg.start, seg.end, hw, hw * 0.5), kind: "stroke", id: line.id });
    }
  }
  if (collapse) {
    for (let bi = 0; bi < m.bundles.length; bi++) {
      const b = m.bundles[bi]!;
      const active = b.lines.filter((id) => drawn.has(id));
      if (active.length < 2) continue;
      const sys = m.lines.find((l) => l.id === active[0])!.system;
      for (let i = 1; i < b.points.length; i++) {
        out.push({ quad: segQuad(b.points[i - 1]!, b.points[i]!, trunkHalf(sys), 2), kind: "stroke", id: `trunk:${bi}` });
      }
    }
  }
  const served = new Set<number>();
  for (const l of m.lines) if (drawn.has(l.id)) for (const s of l.stops) served.add(s.station);
  const drawnMember = (idx: number): number | null => {
    if (served.has(idx)) return idx;
    const st = m.stations[idx]!;
    if (st.join === undefined) return null;
    return m.joins[st.join]!.find((j) => served.has(j)) ?? null;
  };
  for (const tie of m.ties) {
    const a = drawnMember(tie.stations[0]);
    const b = drawnMember(tie.stations[1]);
    if (a === null || b === null) continue;
    const pts: Pt[] = [[m.stations[a]!.x, m.stations[a]!.y], ...tie.via, [m.stations[b]!.x, m.stations[b]!.y]];
    for (let i = 1; i < pts.length; i++) out.push({ quad: segQuad(pts[i - 1]!, pts[i]!, tieHalf(size), 0), kind: "tie", id: "tie" });
  }
  return out;
}

// ---------------------------------------------------------------- the boxes of what is placed

/** A placed line name's box at `size`, user units (padded when `pad`). */
export function labelQuad(l: Pick<PlacedLabel, "x" | "y" | "deg" | "shift" | "gap" | "width">, size: DiagramSize, pad = 0): Quad {
  const f = LABEL_SCALE[size];
  const rad = (l.deg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const across = l.shift + l.gap * f;
  const cx = l.x - uy * across;
  const cy = l.y + ux * across;
  return boxQuad(cx, cy, ux, uy, (l.width * f) / 2 + pad, (LABEL_H * f) / 2 + pad);
}

export function endQuad(e: Pick<PlacedEnd, "ax" | "ay" | "dx" | "dy" | "widths">, size: DiagramSize, pad = 0): Quad {
  const f = LABEL_SCALE[size];
  const tw = e.widths.reduce((a, b) => a + b, 0) + (e.widths.length - 1) * 4;
  return rectQuad(
    e.ax + e.dx * f - pad,
    e.ay + (e.dy - CHIP_H / 2) * f - pad,
    e.ax + (e.dx + tw) * f + pad,
    e.ay + (e.dy + CHIP_H / 2) * f + pad,
  );
}

export function countQuad(c: Pick<PlacedCount, "x" | "y" | "text" | "anchor">, size: DiagramSize, pad = 0): Quad {
  const f = LABEL_SCALE[size];
  const w = countTextPx(c.text) * f;
  const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2;
  return rectQuad(x0 - pad, c.y - 6 * f - pad, x0 + w + pad, c.y + 6 * f + pad);
}

function inside(m: DiagramModel, q: Quad): boolean {
  const [x0, y0, x1, y1] = bounds(q);
  return x0 >= 2 && y0 >= 2 && x1 <= m.width - 2 && y1 <= m.height - 2;
}

// ---------------------------------------------------------------- placing

type Piece = { a: Pt; b: Pt; ux: number; uy: number; len: number };

/** Consecutive collinear pieces joined into straight runs. */
function straightRuns(pieces: { a: Pt; b: Pt }[]): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    const dx = p.b[0] - p.a[0];
    const dy = p.b[1] - p.a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const ux = dx / len;
    const uy = dy / len;
    const last = out[out.length - 1];
    if (
      last &&
      Math.abs(last.ux * uy - last.uy * ux) < 0.02 &&
      last.ux * ux + last.uy * uy > 0 &&
      Math.hypot(last.b[0] - p.a[0], last.b[1] - p.a[1]) < 0.5
    ) {
      last.b = p.b;
      last.len = Math.hypot(last.b[0] - last.a[0], last.b[1] - last.a[1]);
      continue;
    }
    out.push({ a: p.a, b: p.b, ux, uy, len });
  }
  return out;
}

interface Candidate {
  x: number;
  y: number;
  deg: number;
  shift: number;
  gap: number;
  score: number;
}

/** Candidate places along `runs`, best first: nearest the preferred point, the whole name beside its run. */
function candidates(runs: Piece[], width: number, shiftAbs: number, sizes: DiagramSize[], prefer: Pt | null): Candidate[] {
  const out: Candidate[] = [];
  const longest = runs.reduce<Piece | null>((a, r) => (!a || r.len > a.len ? r : a), null);
  const target: Pt | null =
    prefer ?? (longest ? [(longest.a[0] + longest.b[0]) / 2, (longest.a[1] + longest.b[1]) / 2] : null);
  for (const r of runs) {
    const deg = readableAngle(r.ux, r.uy);
    const rad = (deg * Math.PI) / 180;
    const lx = Math.cos(rad);
    const ly = Math.sin(rad);
    const step = 4;
    for (let t = 0; t <= r.len + 1e-6; t += step) {
      const x = r.a[0] + r.ux * t;
      const y = r.a[1] + r.uy * t;
      let overhang = 0;
      for (const size of sizes) {
        const half = (width * LABEL_SCALE[size]) / 2;
        overhang += Math.max(0, half - t) + Math.max(0, t + half - r.len);
      }
      for (const sy of [-1, 1]) {
        const shift = sy * shiftAbs;
        const gap = sy * LABEL_GAP;
        // The text's centre at Lines.
        const across = shift + gap;
        const cx = x - ly * across;
        const cy = y + lx * across;
        const dist = target ? Math.hypot(cx - target[0], cy - target[1]) : 0;
        out.push({ x, y, deg, shift, gap, score: dist + overhang * 2 });
      }
    }
  }
  return out.sort((p, q) => p.score - q.score);
}

export function placeLabels(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  names: readonly PlacedName[],
  marks: readonly Mark[],
): Placement {
  const trunks = trunkMode(m, drawn);
  const index = {} as Record<DiagramSize, Index>;
  for (const size of SIZES) {
    index[size] = new Index();
    for (const it of drawnItems(m, drawn, size, names, marks)) index[size].add(it);
  }
  const pad = (size: DiagramSize) => PAD_PX / SCALE[size];
  const lineById = new Map(m.lines.map((l) => [l.id, l]));
  const named: Record<DiagramSize, Set<string>> = { network: new Set(), lines: new Set(), stops: new Set() };
  const labels: PlacedLabel[] = [];
  const ends: PlacedEnd[] = [];
  const counts: PlacedCount[] = [];
  const dropped: string[] = [];

  const clearAt = (q: Quad, size: DiagramSize, ignore?: (it: Item) => boolean) =>
    inside(m, q) && !index[size].hit(q, ignore);

  // 2. End chips, beside the written name at each end of a rail line (not where a Caltrain station heads a join).
  const placeEnds = () => {
  const nameById = new Map(names.map((n) => [n.id, n]));
  const chipsByName = new Map<string, DiagramLine[]>();
  for (const line of m.lines) {
    if (!drawn.has(line.id) || line.system === "caltrain" || line.system === "ferry" || line.stops.length < 2) continue;
    for (const endIdx of [line.stops[0]!.station, line.stops[line.stops.length - 1]!.station]) {
      const st = m.stations[endIdx]!;
      let nameId = st.id;
      if (st.join !== undefined) {
        const group = m.joins[st.join]!.map((idx) => m.stations[idx]!).filter((x) => x.lines.some((lid) => drawn.has(lid)));
        if (group.length >= 2) {
          if (group[0]!.system === "caltrain") continue;
          nameId = group[0]!.id;
        }
      }
      const list = chipsByName.get(nameId) ?? [];
      if (!list.some((x) => x.id === line.id)) list.push(line);
      chipsByName.set(nameId, list);
    }
  }
  // A row of chips beside `nm` at every one of `chipSizes`, or false where none is clear.
  const tryChips = (nm: PlacedName, nameId: string, lines: DiagramLine[], chipSizes: DiagramSize[], key: string): boolean => {
    const widths = lines.map(chipWidth);
    const tw = widths.reduce((a, b) => a + b, 0) + (lines.length - 1) * 4;
    // The name's box around its anchor in screen px, the largest at the sizes wanted.
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    for (const size of chipSizes) {
      const b = nameBox(nm, size);
      bx0 = Math.min(bx0, (b.x0 - nm.x) * SCALE[size]);
      bx1 = Math.max(bx1, (b.x1 - nm.x) * SCALE[size]);
      by0 = Math.min(by0, (b.y0 - nm.y) * SCALE[size]);
      by1 = Math.max(by1, (b.y1 - nm.y) * SCALE[size]);
    }
    const aligned =
      nm.textAnchor === "start" ? [bx0, (bx0 + bx1) / 2 - tw / 2, bx1 - tw] : nm.textAnchor === "end" ? [bx1 - tw, (bx0 + bx1) / 2 - tw / 2, bx0] : [(bx0 + bx1) / 2 - tw / 2, bx0, bx1 - tw];
    const below = by1 + 3 + CHIP_H / 2;
    const above = by0 - 3 - CHIP_H / 2;
    const mid = (by0 + by1) / 2;
    const up = nm.side === "N" || nm.side === "NE" || nm.side === "NW";
    const rows: [number, number][] = [];
    for (const dy of up ? [above, below] : [below, above]) for (const dx of aligned) rows.push([dx, dy]);
    rows.push([bx1 + 5, mid], [bx0 - 5 - tw, mid]);
    for (const dy of up ? [above - CHIP_H - 2, below + CHIP_H + 2] : [below + CHIP_H + 2, above - CHIP_H - 2]) for (const dx of aligned) rows.push([dx, dy]);
    for (const dy of [by0 + CHIP_H / 2, by1 - CHIP_H / 2]) rows.push([bx1 + 5, dy], [bx0 - 5 - tw, dy]);
    for (const [dx, dy] of rows) {
      const e = { ax: nm.x, ay: nm.y, dx, dy, widths };
      if (chipSizes.every((size) => clearAt(endQuad(e, size, pad(size)), size))) {
        const at = SIZES.filter((s) => chipSizes.includes(s));
        const end: PlacedEnd = { key, nameId, lines, ...e, at };
        ends.push(end);
        for (const size of at) {
          index[size].add({ quad: endQuad(end, size), kind: "end", id: nameId });
          for (const l of lines) named[size].add(l.id);
        }
        return true;
      }
    }
    return false;
  };

  for (const [nameId, lines] of chipsByName) {
    const nm = nameById.get(nameId);
    if (!nm) continue;
    if (!tryChips(nm, nameId, lines, ["lines", "stops"], `end:${nameId}`)) dropped.push(`end:${nameId}`);
  }

  // A line no label or end chip names at a size gets a chip of its own beside one of its stations' names there:
  // a station only it serves first, then its ends, then the rest.
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const want = SIZES.filter((size) => !named[size].has(line.id));
    if (!want.length) continue;
    const ids = [...new Set(line.stops.map((sp) => sp.station))];
    const ends2 = new Set([line.stops[0]!.station, line.stops[line.stops.length - 1]!.station]);
    const rank = (idx: number) => {
      const st = m.stations[idx]!;
      const only = st.lines.filter((lid) => drawn.has(lid)).length === 1;
      return only ? 0 : ends2.has(idx) ? 1 : 2;
    };
    const hosts = ids
      .sort((a, b) => rank(a) - rank(b))
      .map((idx) => nameById.get(drawnMemberName(idx)))
      .filter((nm): nm is PlacedName => !!nm);
    const groups: DiagramSize[][] = want.length > 1 ? [want, ...want.map((s) => [s])] : [want];
    for (const group of groups) {
      if (group.some((s) => named[s].has(line.id))) continue;
      for (const nm of hosts) {
        // A name left out at a size it would otherwise show at (a ferry terminal's at Lines, ./names.ts) hosts the
        // chip at its mark: the chip sits where the name would start.
        const host = group.every((s) => nameShows(nm, s)) ? nm : group.every((s) => showsAtSize(nm.from, s)) ? { ...nm, lines: [""] } : null;
        if (!host) continue;
        if (tryChips(host, nm.id, [line], group, `end:${nm.id}:${line.id}@${group.join("+")}`)) break;
      }
    }
  }
  };

  // The id of the name written for station `idx` (a drawn join writes one member's name).
  const drawnMemberName = (idx: number): string => {
    const st = m.stations[idx]!;
    if (st.join === undefined) return st.id;
    const group = m.joins[st.join]!.map((i) => m.stations[i]!).filter((x) => x.lines.some((lid) => drawn.has(lid)));
    return group.length >= 2 ? group[0]!.id : st.id;
  };

  // 3. Counts beside each run of three or more Muni or VTA ticks, at Lines.
  const placeCounts = () => {
  const tickIds = new Set(marks.filter((mk) => mk.isTick).map((mk) => mk.primary));
  const counted = new Set<string>();
  for (const line of m.lines) {
    if (!drawn.has(line.id) || (line.system !== "muni" && line.system !== "vta")) continue;
    const segs = buildOffsetSegments(m, line, drawn, false);
    const runs: number[][] = [];
    let run: number[] = [];
    for (const stop of line.stops) {
      if (tickIds.has(stop.station)) run.push(stop.station);
      else {
        if (run.length) runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    for (const r of runs) {
      if (r.length < 3) continue;
      const key = [...r].sort((a, b) => a - b).join(",");
      if (counted.has(key)) continue;
      counted.add(key);
      const text = `${r.length} stops`;
      const mid = Math.floor(r.length / 2);
      const order = r.map((idx, k) => ({ idx, k })).sort((p, q) => Math.abs(p.k - mid) - Math.abs(q.k - mid));
      let placed = false;
      for (const { idx } of order) {
        const stop = line.stops.find((s) => s.station === idx)!;
        const seg = segs.find((sg) => stop.s >= sg.s0 - 0.1 && stop.s <= sg.s1 + 0.1);
        if (!seg) continue;
        const t = (stop.s - seg.s0) / Math.max(1e-4, seg.s1 - seg.s0);
        const px = seg.start[0] + (seg.end[0] - seg.start[0]) * t;
        const py = seg.start[1] + (seg.end[1] - seg.start[1]) * t;
        const nx = -seg.uy;
        const ny = seg.ux;
        for (const sg of [1, -1]) {
          const ox = nx * sg;
          const oy = ny * sg;
          const anchor: PlacedCount["anchor"] = ox > 0.3 ? "start" : ox < -0.3 ? "end" : "middle";
          const d = anchor === "middle" ? 12 : 11;
          const c = { x: px + ox * d, y: py + oy * d, text, anchor };
          if (clearAt(countQuad(c, "lines", pad("lines")), "lines")) {
            const count: PlacedCount = { key: `count:${line.id}:${key}`, line: line.id, ...c, at: ["lines"] };
            counts.push(count);
            index.lines.add({ quad: countQuad(count, "lines"), kind: "count", id: count.key });
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) dropped.push(`count:${line.id}:${m.stations[r[mid]!]!.id}`);
    }
  }
  };

  // 1. Line names, trunk names and bundle names: every drawn line is named at every size first.
  const tryPlace = (
    key: string,
    kind: PlacedLabel["kind"],
    system: SystemId,
    lines: DiagramLine[],
    trunk: boolean,
    runsAt: (size: DiagramSize) => Piece[],
    shiftAbs: number,
    sizes: DiagramSize[],
    prefer: Pt | null,
  ): DiagramSize[] => {
    if (!sizes.length) return [];
    const { parts, width } = labelParts(system, lines, trunk);
    const groups: DiagramSize[][] = [sizes];
    if (sizes.length > 1) {
      const rest = sizes.filter((s) => s !== "network");
      if (sizes.includes("network") && rest.length) groups.push(["network"], rest);
      if (rest.length > 1) groups.push(...rest.map((s) => [s]));
    }
    const done = new Set<DiagramSize>();
    for (const group of groups) {
      const want = group.filter((s) => !done.has(s));
      if (want.length !== group.length || !want.length) continue;
      const runs = runsAt(want.includes("lines") ? "lines" : want[0]!);
      const list = candidates(runs, width, shiftAbs, want, prefer);
      const fits = (c: Candidate, nameGap: number) => {
        const lbl = { x: c.x, y: c.y, deg: c.deg, shift: c.shift, gap: c.gap, width };
        return want.every((size) =>
          clearAt(labelQuad(lbl, size, pad(size)), size) &&
          (nameGap <= PAD_PX || clearAt(labelQuad(lbl, size, nameGap / SCALE[size]), size, (it) => it.kind !== "name")),
        );
      };
      const picked = list.find((c) => fits(c, NAME_GAP_PX)) ?? list.find((c) => fits(c, PAD_PX));
      if (picked) {
        const lbl = { x: picked.x, y: picked.y, deg: picked.deg, shift: picked.shift, gap: picked.gap, width };
        const at = SIZES.filter((s) => want.includes(s));
        const placed: PlacedLabel = {
          key: groups.length > 1 && want.length < sizes.length ? `${key}@${at.join("+")}` : key,
          kind,
          system,
          lines: lines.map((l) => l.id),
          parts,
          ...lbl,
          at,
        };
        labels.push(placed);
        for (const size of at) {
          index[size].add({ quad: labelQuad(placed, size), kind: "label", id: placed.key });
          for (const l of lines) named[size].add(l.id);
          done.add(size);
        }
      }
    }
    return [...done];
  };

  const lineRunsAt = (line: DiagramLine, includeBundled: boolean) => (size: DiagramSize) => {
    const collapse = size === "network" && trunks;
    const segs = buildOffsetSegments(m, line, drawn, collapse).filter((sg) => includeBundled || !sg.inTrunk);
    return straightRuns(segs.map((sg) => ({ a: sg.start, b: sg.end })));
  };
  const bundleRuns = (bi: number) => () => straightRuns(
    m.bundles[bi]!.points.slice(1).map((b, i) => ({ a: m.bundles[bi]!.points[i]!, b })),
  );

  // 3a. Each line along a stretch where it runs on its own, at every size where it does.
  const drawnLines = m.lines.filter((l) => drawn.has(l.id));
  const ordered = [...drawnLines].sort((a, b) => Number(b.system === "caltrain") - Number(a.system === "caltrain"));
  for (const line of ordered) {
    const solo = buildOffsetSegments(m, line, drawn, false).some((sg) => !sg.inTrunk);
    if (!solo) continue;
    tryPlace(`line:${line.id}`, "line", line.system, [line], false, lineRunsAt(line, false), 0, [...SIZES], line.labels?.[0] ?? null);
  }

  // 3b. Trunk names at Whole network: on each long trunk, the layout's named ones, and any naming a line still unnamed.
  if (trunks) {
    for (let bi = 0; bi < m.bundles.length; bi++) {
      const b = m.bundles[bi]!;
      const active = b.lines.filter((id) => drawn.has(id)).map((id) => lineById.get(id)!);
      if (active.length < 2) continue;
      const sys = active[0]!.system;
      const longest = Math.max(...straightRuns(b.points.slice(1).map((p, i) => ({ a: b.points[i]!, b: p }))).map((r) => r.len));
      const needed = active.some((l) => !named.network.has(l.id));
      if (!needed && !b.label && (sys === "ferry" || longest < 96)) continue;
      tryPlace(`trunk:${bi}`, "trunk", sys, active, true, bundleRuns(bi), 0, ["network"], b.label ?? null);
    }
  }

  // 3c. Bundle names, for lines that never run alone (and at Whole network when one system is on).
  const bundleOrder = m.bundles
    .map((b, bi) => ({ b, bi, len: straightRuns(b.points.slice(1).map((p, i) => ({ a: b.points[i]!, b: p }))).reduce((a, r) => a + r.len, 0) }))
    .sort((p, q) => q.b.lines.length - p.b.lines.length || q.len - p.len);
  for (const { b, bi } of bundleOrder) {
    const active = b.lines.filter((id) => drawn.has(id)).map((id) => lineById.get(id)!);
    if (active.length < 2) continue;
    const sizes = SIZES.filter((size) => !(size === "network" && trunks) && active.some((l) => !named[size].has(l.id)));
    // Clear of the outer lane on either side (a bundle that keeps its lanes from a wider one is off centre).
    const hb = Math.max(...[...bundleSlots(m, drawn)[bi]!.values()].map(Math.abs)) * LANE_GAP;
    tryPlace(`bundle:${bi}`, "bundle", active[0]!.system, active, false, bundleRuns(bi), hb, sizes, b.label ?? null);
  }

  // 3d. Any line still unnamed at a size: its own name beside any stretch of it, bundled or not.
  for (const line of ordered) {
    const sizes = SIZES.filter((size) => !named[size].has(line.id));
    if (!sizes.length) continue;
    const runsAt = (size: DiagramSize) => {
      const collapse = size === "network" && trunks;
      return straightRuns(buildOffsetSegments(m, line, drawn, collapse).map((sg) => ({ a: sg.start, b: sg.end })));
    };
    // Beside a bundle the name sits outside its outer lane.
    const inBundle = buildOffsetSegments(m, line, drawn, false).some((sg) => sg.inTrunk);
    tryPlace(`name:${line.id}`, "line", line.system, [line], false, runsAt, inBundle ? 2 * LANE_GAP : 0, sizes, line.labels?.[0] ?? null);
  }

  placeEnds();
  placeCounts();

  const unnamed = {} as Record<DiagramSize, string[]>;
  for (const size of SIZES) unnamed[size] = drawnLines.filter((l) => !named[size].has(l.id)).map((l) => l.id);
  return { labels, ends, counts, unnamed, dropped };
}

// ---------------------------------------------------------------- checking

/**
 * Every pair of drawn words that overlap at `size` (names, line names, end chips, counts), and every word that sits on
 * a mark, stroke or tie it does not belong to, from the same estimated boxes the placement uses, unpadded.
 */
export function collisions(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  size: DiagramSize,
  names: readonly PlacedName[],
  marks: readonly Mark[],
  placement: Placement,
): string[] {
  const words: Item[] = [];
  for (const it of drawnItems(m, drawn, size, names, marks)) if (it.kind === "name") words.push(it);
  for (const l of placement.labels) if (l.at.includes(size)) words.push({ quad: labelQuad(l, size), kind: "label", id: l.key });
  for (const e of placement.ends) if (e.at.includes(size)) words.push({ quad: endQuad(e, size), kind: "end", id: e.key });
  for (const c of placement.counts) if (c.at.includes(size)) words.push({ quad: countQuad(c, size), kind: "count", id: c.key });
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      if (quadsOverlap(words[i]!.quad, words[j]!.quad)) out.push(`${words[i]!.kind}:${words[i]!.id} x ${words[j]!.kind}:${words[j]!.id}`);
    }
  }
  const drawnShapes = drawnItems(m, drawn, size, names, marks).filter((it) => it.kind !== "name");
  for (const w of words) {
    if (w.kind === "name") continue;
    for (const s of drawnShapes) {
      if (quadsOverlap(w.quad, s.quad)) {
        out.push(`${w.kind}:${w.id} x ${s.kind}:${s.id}`);
        break;
      }
    }
  }
  return out;
}
