// Where each Caltrain train's chip sits beside its line on the Lines diagram (board 23: the kit's TrainChip, on the
// side the names are not, with an arrow for its way). Station names are the diagram's and are placed without knowing
// where the trains are, so the chips step aside for them, as the map's do (../chips.ts › chooseSides). A chip sits
// level with its train's place, on the side away from its nearest Caltrain station's name first, then the other side,
// so long as it covers no word (a name, line name, end chip, stop count, or a chip already placed); it may cross
// another line's stroke, as board 23's chip crosses the T's, and of two free sides it takes the one that crosses
// fewer. Only when both sides would cover a word does it go round to a corner, and only to the corner behind its
// train, toward where it has come from: a corner ahead would draw it past the stop it stands at or is coming to.
// With no spot free, the one that covers and crosses least, behind or level. Pure.
import { countQuad, endQuad, labelQuad, placeLabels, quadsOverlap } from "./labels";
import { buildMarks } from "./marks";
import { buildOffsetSegments, pointAt, SCALE, type DiagramModel, type DiagramSize } from "./model";
import { nameBox, placeNames, showsAtSize } from "./names";

/** Level with the train's place east or west of its line, or a corner, just above or below that. */
export type ChipSide = "e" | "w" | "ne" | "se" | "nw" | "sw";
/** From the train's place to the chip's near edge (px); 21 for the picked train, clear of its 28 px badge. */
export const CHIP_OFF = 7;
export const CHIP_OFF_PICKED = 21;
/** A corner chip's centre is this far (px) above or below the place: clear of a name level with a station, and 2 px clear of a chip level with it. */
export const CORNER_PX = 22;
/** The chip's height (px), the kit's TrainChip sm. */
const CHIP_H = 20;
/** What a spot costs for each word it covers (twice that for its own station's name); a stroke crossed costs 1. */
const WORD = 4;
/** A chip on another hides a train's number, which is worse than a word: it costs more than its own station's name. */
const ON_CHIP = 3 * WORD;

/**
 * A Caltrain chip's width (px): the arrow (10) and the gap (2), then the kit's TrainChip sm, whose content is 32 px at
 * least (11 px mono digits) with 5 px padding either side: 54 px for any train number of up to four digits.
 */
export const chipWidth = (n: string) => 22 + Math.max(32, n.length * 7);

type Pt = [number, number];
type Quad = Pt[];
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** The words and strokes to keep off; a word that is a station's name carries its id. */
type Obstacles = { quads: { q: Quad; name?: string }[]; segs: [Pt, Pt][] };

const quadOf = (b: Box): Quad => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
const memo = new WeakMap<DiagramModel, Map<string, Record<DiagramSize, Obstacles>>>();

/** What a chip must keep off at each size, for the lines drawn: the words the drawing writes, and the other lines' strokes. */
function obstacles(m: DiagramModel, drawn: ReadonlySet<string>, size: DiagramSize): Obstacles {
  let byDrawn = memo.get(m);
  if (!byDrawn) memo.set(m, (byDrawn = new Map()));
  const key = [...drawn].sort().join("|");
  let all = byDrawn.get(key);
  if (!all) {
    if (byDrawn.size >= 8) byDrawn.clear();
    const names = placeNames(m, drawn), marks = buildMarks(m, drawn, names), placed = placeLabels(m, drawn, names, marks);
    const segs: [Pt, Pt][] = [];
    for (const line of m.lines) {
      if (line.system === "caltrain" || !drawn.has(line.id)) continue;
      for (const sg of buildOffsetSegments(m, line, drawn, false)) segs.push([sg.start, sg.end]);
    }
    const at = (sz: DiagramSize): Obstacles => ({
      quads: [
        ...names.filter((n) => showsAtSize(n.from, sz)).map((n) => ({ q: quadOf(nameBox(n, sz)), name: n.id })),
        ...placed.labels.filter((l) => l.at.includes(sz)).map((l) => ({ q: labelQuad(l, sz) as Quad })),
        ...placed.ends.filter((e) => e.at.includes(sz)).map((e) => ({ q: endQuad(e, sz) as Quad })),
        ...placed.counts.filter((c) => c.at.includes(sz)).map((c) => ({ q: countQuad(c, sz) as Quad })),
      ],
      segs,
    });
    byDrawn.set(key, (all = { network: at("network"), lines: at("lines"), stops: at("stops") }));
  }
  return all[size];
}

/** True when the segment p–q enters `r` (Liang–Barsky). */
function segmentIn(p: Pt, q: Pt, r: Box): boolean {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  for (const [e, d] of [[-dx, p[0] - r.x0], [dx, r.x1 - p[0]], [-dy, p[1] - r.y0], [dy, r.y1 - p[1]]] as const) {
    if (Math.abs(e) < 1e-9) {
      if (d < 0) return false;
    } else if (e < 0) t0 = Math.max(t0, d / e);
    else t1 = Math.min(t1, d / e);
    if (t0 > t1) return false;
  }
  return true;
}

const hits = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The chip's box (user units) at `spot` beside the point `p`. */
export function chipBox(p: { x: number; y: number }, spot: ChipSide, number: string, size: DiagramSize, picked = false): Box {
  const k = SCALE[size], off = (picked ? CHIP_OFF_PICKED : CHIP_OFF) / k, w = chipWidth(number) / k, h = CHIP_H / 2 / k;
  const cy = p.y + (spot[0] === "n" ? -CORNER_PX / k : spot[0] === "s" ? CORNER_PX / k : 0);
  return spot.endsWith("e") ? { x0: p.x + off, x1: p.x + off + w, y0: cy - h, y1: cy + h } : { x0: p.x - off - w, x1: p.x - off, y0: cy - h, y1: cy + h };
}

export type ChipAsk = { id: string; line: string; s: number; direction: "nb" | "sb"; picked?: boolean };

/**
 * The corners a chip may take: those behind its train, toward where it has come from (`n` above its place, `s` below
 * it). Its way along the drawing is the line's at its place (toward the line's end southbound, its start northbound);
 * where that runs more across the drawing than up or down it (|dy| under a half), a corner above or below is beside
 * the train rather than ahead of it, and either may be taken. Caltrain's spine runs straight down the drawing.
 */
export function behind(angle: number, direction: "nb" | "sb"): ("n" | "s")[] {
  const dy = Math.sin(angle) * (direction === "sb" ? 1 : -1);
  return Math.abs(dy) < 0.5 ? ["n", "s"] : [dy > 0 ? "n" : "s"];
}

/** A spot's cost: the words it covers (and chips, and the drawing's edge), and the strokes it crosses. */
type Cost = { words: number; strokes: number };
const total = (c: Cost) => c.words + c.strokes;

/** Each Caltrain chip's spot, by train: the picked train's first, then in the order given (the later report last). None at Whole network. */
export function chipSpots(m: DiagramModel, drawn: ReadonlySet<string>, size: DiagramSize, asks: readonly ChipAsk[]): Map<string, ChipSide> {
  const out = new Map<string, ChipSide>();
  if (size === "network") return out;
  const obs = obstacles(m, drawn, size), pad = 2 / SCALE[size];
  const placed: Box[] = [];
  for (const a of [...asks].sort((x, y) => Number(Boolean(y.picked)) - Number(Boolean(x.picked)))) {
    const line = m.lines.find((l) => l.id === a.line);
    const p = line ? pointAt(m, line.id, a.s, { drawn, size }) : null;
    if (!line || !p) continue;
    let near: { station: number; s: number } | undefined;
    for (const st of line.stops) if (!near || Math.abs(st.s - a.s) < Math.abs(near.s - a.s)) near = st;
    const named = near ? m.stations[near.station]?.side : undefined;
    const first: "e" | "w" = named?.includes("E") ? "w" : named?.includes("W") ? "e" : a.direction === "nb" ? "w" : "e";
    const second = first === "e" ? "w" : "e";
    // The name of the station it is at or nearest (written once for a join) is the last word it may cover.
    const st = near ? m.stations[near.station] : undefined;
    const own = new Set(st ? (st.join !== undefined ? m.joins[st.join]!.map((i) => m.stations[i]!.id) : [st.id]) : []);
    const costOf = (spot: ChipSide): { spot: ChipSide; cost: Cost; box: Box } => {
      // 2 px round the chip: the names' boxes are estimated from their length, and a word should not touch it.
      const box = chipBox(p, spot, a.id, size, a.picked);
      const wide: Box = { x0: box.x0 - pad, x1: box.x1 + pad, y0: box.y0 - pad, y1: box.y1 + pad }, q = quadOf(wide);
      // A word hidden costs more than a stroke crossed (the canvas lets a chip cross the T's stroke), and a number hidden more again.
      const cost: Cost = { words: 0, strokes: 0 };
      for (const o of obs.quads) if (quadsOverlap(q, o.q)) cost.words += o.name !== undefined && own.has(o.name) ? 2 * WORD : WORD;
      for (const [s0, s1] of obs.segs) if (segmentIn(s0, s1, wide)) cost.strokes += 1;
      for (const b of placed) if (hits(wide, b)) cost.words += ON_CHIP;
      if (box.x0 < 0 || box.y0 < 0 || box.x1 > m.width || box.y1 > m.height) cost.words += WORD;
      return { spot, cost, box };
    };
    /** Of these, the first that covers no word and crosses fewest strokes. */
    const free = (spots: ReturnType<typeof costOf>[]) =>
      spots.filter((x) => x.cost.words === 0).reduce<ReturnType<typeof costOf> | null>((b, x) => (!b || x.cost.strokes < b.cost.strokes ? x : b), null);
    const level = ([first, second] as ChipSide[]).map(costOf);
    let best = free(level);
    if (!best) {
      const corners = behind(p.angle, a.direction).flatMap((c) => [`${c}${first}`, `${c}${second}`] as ChipSide[]).map(costOf);
      best = free(corners) ?? [...level, ...corners].reduce((b, x) => (total(x.cost) < total(b.cost) ? x : b));
    }
    out.set(a.id, best.spot);
    placed.push(best.box);
  }
  return out;
}
