// Station name placement, multi-line wrapping, size-visibility thresholds (`data-from`), and bounding-box
// collision checks (name-vs-name and name-vs-stroke) at all three diagram sizes.
import type { NameSide } from "@caltrip/data/diagram";
import {
  buildOffsetSegments,
  SCALE,
  soloSystem,
  stationLanePoints,
  type DiagramModel,
  type DiagramSize,
  type DiagramStation,
} from "./model";

export interface PlacedName {
  /** Station id written in `data-name-of`. */
  id: string;
  /** Full text (exact network.json name). */
  text: string;
  /** Wrapped display lines (1 or 2 lines). */
  lines: string[];
  /** Anchor x, y in SVG user units. */
  x: number;
  y: number;
  side: NameSide;
  textAnchor: "start" | "middle" | "end";
  /** True for rank 0 and connecting stations (bold, larger at lines/stops). */
  big: boolean;
  /** Earliest size at which this name shows (`data-from`). */
  from: DiagramSize;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Board 29 font sizes on screen (px). In SVG user units: screenPx / SCALE[size]. */
export function nameFontPx(big: boolean, size: DiagramSize): number {
  if (size === "network") return 11;
  if (size === "lines") return big ? 13 : 12;
  return big ? 14 : 13;
}

/** Approximate glyph width factor for Archivo (slightly conservative so clean estimates guarantee clean renders). */
function charWidthEm(ch: string): number {
  if (ch === " ") return 0.28;
  if ("ilI1tfrj.,'|:;!()".includes(ch)) return 0.34;
  if ("MWmw@&%".includes(ch)) return 0.84;
  if (ch >= "A" && ch <= "Z") return 0.67;
  if (ch >= "0" && ch <= "9") return 0.58;
  return 0.55;
}

/** Estimated text width in user units at `size`. */
export function estimateTextWidth(text: string, big: boolean, size: DiagramSize): number {
  const fontU = nameFontPx(big, size) / SCALE[size];
  const boldFactor = big ? 1.06 : 1.0;
  let ems = 0;
  for (const ch of text) ems += charWidthEm(ch);
  return ems * fontU * boldFactor;
}

/** Wraps long multi-word names onto 2 or 3 balanced lines so compact regions stay readable without renaming anything. */
export function wrapStationName(name: string, maxChars = 16): string[] {
  if (name.length <= maxChars) return [name];

  const breaks: { idx: number; keepOnLeft: boolean }[] = [];
  for (let i = 1; i < name.length - 1; i++) {
    const ch = name[i];
    if (ch === " ") breaks.push({ idx: i, keepOnLeft: false });
    else if (ch === "/" || ch === "-") breaks.push({ idx: i, keepOnLeft: true });
  }
  if (breaks.length === 0) return [name];

  const splitAt = (b: { idx: number; keepOnLeft: boolean }): [string, string] => {
    const cut = b.keepOnLeft ? b.idx + 1 : b.idx;
    return [name.slice(0, cut).trim(), name.slice(b.idx + 1).trim()];
  };

  // Pick the most balanced 2-line split.
  let best2: string[] | null = null;
  let best2Max = Infinity;
  let best2Diff = Infinity;
  for (const b of breaks) {
    const [a, c] = splitAt(b);
    if (!a || !c) continue;
    const mx = Math.max(a.length, c.length);
    const diff = Math.abs(a.length - c.length);
    if (mx < best2Max || (mx === best2Max && diff < best2Diff)) {
      best2Max = mx;
      best2Diff = diff;
      best2 = [a, c];
    }
  }
  if (!best2) return [name];
  if (name.length <= maxChars * 2 - 2 || best2Max <= maxChars) return best2;

  // For ultra-long names (e.g. 34–45 char ferry terminals), pick the most balanced 3-line split.
  let best3: string[] | null = null;
  let best3Max = Infinity;
  let best3Span = Infinity;
  for (let i = 0; i < breaks.length; i++) {
    const b1 = breaks[i]!;
    const cut1 = b1.keepOnLeft ? b1.idx + 1 : b1.idx;
    const p1 = name.slice(0, cut1).trim();
    if (!p1) continue;
    for (let j = i + 1; j < breaks.length; j++) {
      const b2 = breaks[j]!;
      if (b2.idx <= b1.idx + 1) continue;
      const cut2 = b2.keepOnLeft ? b2.idx + 1 : b2.idx;
      const p2 = name.slice(b1.idx + 1, cut2).trim();
      const p3 = name.slice(b2.idx + 1).trim();
      if (!p2 || !p3) continue;
      const mx = Math.max(p1.length, p2.length, p3.length);
      const mn = Math.min(p1.length, p2.length, p3.length);
      const span = mx - mn;
      if (mx < best3Max || (mx === best3Max && span < best3Span)) {
        best3Max = mx;
        best3Span = span;
        best3 = [p1, p2, p3];
      }
    }
  }
  return best3 && best3Max < best2Max ? best3 : best2;
}

const SIZE_ORDER: Record<DiagramSize, number> = { network: 0, lines: 1, stops: 2 };

export function showsAtSize(from: DiagramSize, size: DiagramSize): boolean {
  return SIZE_ORDER[size] >= SIZE_ORDER[from];
}

/**
 * Computes which drawn stations have active marks (grouping drawn join members into one mark),
 * their earliest visibility size (`from`), and anchor placement in SVG user units.
 */
export function placeNames(m: DiagramModel, drawn: ReadonlySet<string>): PlacedName[] {
  // Identify drawn stations and line endpoints.
  const endStations = new Set<number>();
  const servedByDrawn = new Set<number>();
  for (const line of m.lines) {
    if (!drawn.has(line.id) || line.stops.length === 0) continue;
    endStations.add(line.stops[0]!.station);
    endStations.add(line.stops[line.stops.length - 1]!.station);
    for (const s of line.stops) servedByDrawn.add(s.station);
  }

  // Drawn ties (both ends have at least one drawn line, or Embarcadero's join partner is drawn).
  const tiedStations = new Set<number>();
  for (const tie of m.ties) {
    const [a, b] = tie.stations;
    const aDrawn = drawnMemberOf(m, a, servedByDrawn);
    const bDrawn = drawnMemberOf(m, b, servedByDrawn);
    if (aDrawn !== null && bDrawn !== null) {
      tiedStations.add(aDrawn);
      tiedStations.add(bDrawn);
    }
  }

  // Group stations by drawn join membership.
  const handled = new Set<number>();
  const out: PlacedName[] = [];

  for (let i = 0; i < m.stations.length; i++) {
    if (!servedByDrawn.has(i) || handled.has(i)) continue;
    const st = m.stations[i]!;
    let members = [i];
    if (st.join !== undefined) {
      const group = m.joins[st.join]!.filter((idx) => servedByDrawn.has(idx));
      if (group.length >= 2) members = group;
    }
    for (const idx of members) handled.add(idx);

    // Primary member (joins[k][0] if drawn, else first drawn member).
    const primary = m.stations[members[0]!]!;
    const isJoin = members.length >= 2;
    const isTied = members.some((idx) => tiedStations.has(idx));
    const isEnd = members.some((idx) => endStations.has(idx));
    const minRank = Math.min(...members.map((idx) => m.stations[idx]!.rank));
    const hasCore = members.some((idx) => {
      const sys = m.stations[idx]!.system;
      return sys === "caltrain" || sys === "bart" || sys === "rail";
    });
    const isMuniOrVta = members.every((idx) => {
      const sys = m.stations[idx]!.system;
      return sys === "muni" || sys === "vta";
    });

    let from: DiagramSize;
    if (isEnd || isJoin || isTied || (minRank === 0 && hasCore)) {
      from = "network";
    } else if (minRank === 0 || (minRank === 1 && !isMuniOrVta)) {
      from = "lines";
    } else {
      from = "stops";
    }
    const big = minRank === 0 || isJoin || isTied || isEnd;

    // Bounding box of the mark across all drawn stopping lanes of all members.
    const markPts: [number, number][] = [];
    for (const idx of members) {
      const pts = stationLanePoints(m, idx, drawn, false);
      if (pts.length) markPts.push(...pts);
      else markPts.push([m.stations[idx]!.x, m.stations[idx]!.y]);
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of markPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const side = primary.side;
    const padAxis = big ? 11 : 9;
    const padDiag = big ? 10 : 8;

    let x = cx;
    let y = cy;
    let textAnchor: PlacedName["textAnchor"] = "start";
    switch (side) {
      case "E":
        x = maxX + padAxis;
        y = cy;
        textAnchor = "start";
        break;
      case "W":
        x = minX - padAxis;
        y = cy;
        textAnchor = "end";
        break;
      case "N":
        x = cx;
        y = minY - padAxis;
        textAnchor = "middle";
        break;
      case "S":
        x = cx;
        y = maxY + padAxis;
        textAnchor = "middle";
        break;
      case "NE":
        x = maxX + padDiag;
        y = minY - padDiag;
        textAnchor = "start";
        break;
      case "NW":
        x = minX - padDiag;
        y = minY - padDiag;
        textAnchor = "end";
        break;
      case "SE":
        x = maxX + padDiag;
        y = maxY + padDiag;
        textAnchor = "start";
        break;
      case "SW":
        x = minX - padDiag;
        y = maxY + padDiag;
        textAnchor = "end";
        break;
    }

    // Wrap long prominent/rank-0 names cleanly onto 2–3 lines; keep dense street stops (`from === "stops"`) on one line so they stay compact vertically.
    const wrapped = big ? wrapStationName(primary.name, 16) : [primary.name];

    out.push({
      id: primary.id,
      text: primary.name,
      lines: wrapped,
      x,
      y,
      side,
      textAnchor,
      big,
      from,
    });
  }
  return out;
}

/** Resolves a tie endpoint: returns `stIdx` if drawn, or a drawn member of its join that connects to the partner. */
export function drawnMemberOf(m: DiagramModel, stIdx: number, servedByDrawn: ReadonlySet<number>): number | null {
  if (servedByDrawn.has(stIdx)) return stIdx;
  const st = m.stations[stIdx];
  if (!st || st.join === undefined) return null;
  for (const alt of m.joins[st.join]!) {
    if (servedByDrawn.has(alt)) return alt;
  }
  return null;
}

/** Computes the estimated bounding box of `name` in user units at `size`. */
export function nameBox(name: PlacedName, size: DiagramSize): Rect {
  const fontU = nameFontPx(name.big, size) / SCALE[size];
  const lineH = fontU * 1.15;
  const width = Math.max(...name.lines.map((line) => estimateTextWidth(line, name.big, size)));
  const totalH = fontU + (name.lines.length - 1) * lineH;

  let x0: number;
  let x1: number;
  if (name.textAnchor === "start") {
    x0 = name.x;
    x1 = name.x + width;
  } else if (name.textAnchor === "end") {
    x0 = name.x - width;
    x1 = name.x;
  } else {
    x0 = name.x - width / 2;
    x1 = name.x + width / 2;
  }

  let y0: number;
  let y1: number;
  if (name.side === "N" || name.side === "NE" || name.side === "NW") {
    // Alphabetic baseline at `y` (last line); grows upward so it never enters the mark below.
    y1 = name.y + fontU * 0.12;
    y0 = name.y - totalH + fontU * 0.12;
  } else if (name.side === "S" || name.side === "SE" || name.side === "SW") {
    // Hanging top at `y` (first line); grows downward so it never enters the mark above.
    y0 = name.y;
    y1 = name.y + totalH;
  } else {
    // Centered vertically around `y` (`E` / `W`).
    y0 = name.y - totalH / 2;
    y1 = name.y + totalH / 2;
  }

  return { x0, y0, x1, y1 };
}

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0;
}

/** Liang-Barsky segment-vs-AABB intersection test (returns true if segment [p, q] enters `r`). */
function segmentIntersectsRect(p: [number, number], q: [number, number], r: Rect): boolean {
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, p[0] - r.x0],
    [dx, r.x1 - p[0]],
    [-dy, p[1] - r.y0],
    [dy, r.y1 - p[1]],
  ];
  for (const [edge, dist] of checks) {
    if (Math.abs(edge) < 1e-9) {
      if (dist < 0) return false;
    } else {
      const t = dist / edge;
      if (edge < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

/** Returns every pair of visible station names whose estimated boxes overlap at `size`. */
export function findNameOverlaps(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  size: DiagramSize,
): { a: string; b: string; boxA: Rect; boxB: Rect }[] {
  const visible = placeNames(m, drawn).filter((n) => showsAtSize(n.from, size));
  const boxes = visible.map((n) => ({ name: n, box: nameBox(n, size) }));
  const hits: { a: string; b: string; boxA: Rect; boxB: Rect }[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (rectsOverlap(boxes[i]!.box, boxes[j]!.box, 0)) {
        hits.push({ a: boxes[i]!.name.id, b: boxes[j]!.name.id, boxA: boxes[i]!.box, boxB: boxes[j]!.box });
      }
    }
  }
  return hits;
}

/** Stroke half-width in user units (colour + casing) for collision testing at `size`. */
function strokeHalfWidthU(system: DiagramStation["system"], size: DiagramSize, isTrunk: boolean): number {
  const s = SCALE[size];
  if (isTrunk) return 3 / s;
  switch (system) {
    case "caltrain":
      return (size === "network" ? 2 : size === "lines" ? 3 : 4) / s;
    case "bart":
    case "rail":
      return (size === "network" ? 2 : size === "lines" ? 3 : 4) / s;
    case "vta":
    case "muni":
      return (size === "network" ? 1.5 : size === "lines" ? 2.5 : 3.5) / s;
    case "ferry":
      return (size === "network" ? 0.75 : size === "lines" ? 1 : 1.25) / s;
  }
}

/** Returns every visible station name whose estimated box crosses any drawn line (or trunk) stroke at `size`. */
export function findNameStrokeCrossings(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  size: DiagramSize,
): { station: string; line: string; box: Rect }[] {
  const visible = placeNames(m, drawn).filter((n) => showsAtSize(n.from, size));
  const collapseTrunks = size === "network" && soloSystem(m, drawn) === null;

  // Gather all drawn stroke segments with their half-widths.
  const strokes: { id: string; a: [number, number]; b: [number, number]; hw: number }[] = [];
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const segs = buildOffsetSegments(m, line, drawn, collapseTrunks);
    for (const seg of segs) {
      if (collapseTrunks && seg.inTrunk) continue;
      strokes.push({
        id: line.id,
        a: seg.start,
        b: seg.end,
        hw: strokeHalfWidthU(line.system, size, false),
      });
    }
  }
  if (collapseTrunks) {
    for (let bi = 0; bi < m.bundles.length; bi++) {
      const b = m.bundles[bi]!;
      const active = b.lines.filter((id) => drawn.has(id));
      if (active.length < 2) continue;
      const firstLine = m.lines.find((l) => l.id === active[0]);
      const hw = strokeHalfWidthU(firstLine?.system ?? "bart", size, true);
      for (let i = 1; i < b.points.length; i++) {
        strokes.push({ id: `trunk:${bi}`, a: b.points[i - 1]!, b: b.points[i]!, hw });
      }
    }
  }

  const hits: { station: string; line: string; box: Rect }[] = [];
  for (const n of visible) {
    const box = nameBox(n, size);
    for (const st of strokes) {
      // Expand rect slightly by stroke half-width (minus a tiny 0.5px tolerance for adjacent halos).
      const pad = Math.max(0, st.hw - 0.5);
      const expanded: Rect = { x0: box.x0 - pad, y0: box.y0 - pad, x1: box.x1 + pad, y1: box.y1 + pad };
      if (segmentIntersectsRect(st.a, st.b, expanded)) {
        hits.push({ station: n.id, line: st.id, box });
        break;
      }
    }
  }
  return hits;
}

/** Returns any visible station name whose estimated box extends outside [0, width] × [0, height]. */
export function findNamesOutOfBounds(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  size: DiagramSize,
): { station: string; box: Rect }[] {
  const visible = placeNames(m, drawn).filter((n) => showsAtSize(n.from, size));
  const out: { station: string; box: Rect }[] = [];
  for (const n of visible) {
    const box = nameBox(n, size);
    if (box.x0 < 0 || box.y0 < 0 || box.x1 > m.width || box.y1 > m.height) {
      out.push({ station: n.id, box });
    }
  }
  return out;
}
