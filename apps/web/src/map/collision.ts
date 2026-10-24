// Where each train's chip goes. A chip sits beside its marker, on the chip side of the line (station names take the
// other side), and never covers the line, another chip, a station or a train. It tries spots nearest first, keeps
// last frame's spot while that still fits, and a chip pushed off its marker gets a hairline leader back to it.
// A chip with nowhere to go is hidden; the train stays on the map and in the text list.

export interface Pt {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ChipRequest {
  id: string;
  /** The marker's centre on screen. */
  at: Pt;
  /** Unit vector on screen pointing to the chip side of the line. */
  side: Pt;
  /** Unit vector on screen along the line. */
  along: Pt;
  width: number;
  height: number;
}

export interface Placement {
  id: string;
  /** Top-left of the chip. */
  x: number;
  y: number;
  /** From the marker's edge to the chip, when the chip had to move away. */
  leader: [Pt, Pt] | null;
  /** Identifies the spot, so the next frame can keep it. */
  slot: string;
  visible: boolean;
}

export interface Scene {
  /** The line on screen as segments. */
  segments: [Pt, Pt][];
  /** Station dots and train markers. */
  dots: { x: number; y: number; r: number }[];
  /** The part of the screen chips may use (inside the chrome and the sheet). */
  bounds: Box;
  /** Places a chip may cover at a cost: station names, which step aside for a chip only when nothing else fits. */
  soft?: { box: Box; cost: number }[];
}

/** Radius of a train marker with its ring, plus air. */
export const MARKER_RADIUS = 7;
const CLEARANCE = 3;
/** A chip keeps its spot unless another is this much cheaper, so chips do not flit between equal spots. */
const STAY = 12;
const GAPS = [4, 14, 26, 42, 60];
const SLIDES = [0, 14, -14, 28, -28, 44, -44];

interface Slot {
  key: string;
  gap: number;
  slide: number;
  flip: boolean;
  cost: number;
}

const SLOTS: Slot[] = [false, true]
  .flatMap((flip) =>
    GAPS.flatMap((gap, g) =>
      SLIDES.map((slide) => ({ key: `${flip ? "o" : "s"}${g}:${slide}`, gap, slide, flip, cost: g * 10 + Math.abs(slide) * 0.6 + (flip ? 30 : 0) })),
    ),
  )
  .sort((a, b) => a.cost - b.cost);

export function placeChips(chips: ChipRequest[], scene: Scene, previous: Map<string, string> = new Map()): Placement[] {
  const placed: Box[] = [];
  const out: Placement[] = [];
  const near = grow(scene.bounds, 80);
  const segments = scene.segments.filter(([a, b]) => overlaps(segmentBox(a, b), near));
  const soft = (scene.soft ?? []).filter((x) => overlaps(x.box, near));
  for (const chip of chips) {
    // Hard rules: inside the bounds, off the line, clear of other chips, stations and trains.
    const fits = (box: Box) =>
      contains(scene.bounds, box) && !segments.some(([a, b]) => segmentHitsBox(a, b, grow(box, CLEARANCE)))
      && !placed.some((p) => overlaps(p, grow(box, CLEARANCE))) && !scene.dots.some((d) => circleHitsBox(d, grow(box, 2)));
    const cost = (slot: Slot, box: Box) => slot.cost + soft.reduce((sum, x) => (overlaps(x.box, box) ? sum + x.cost : sum), 0);
    let best: { slot: Slot; box: Box; cost: number } | null = null;
    let kept: { slot: Slot; box: Box; cost: number } | null = null;
    for (const slot of SLOTS) {
      if (best && slot.cost >= best.cost) break; // slots are sorted by their own cost; nothing later can win
      const box = boxFor(chip, slot);
      if (!fits(box)) continue;
      const c = cost(slot, box);
      if (!best || c < best.cost) best = { slot, box, cost: c };
    }
    const prev = SLOTS.find((s) => s.key === previous.get(chip.id));
    if (prev && best && prev.key !== best.slot.key) {
      const box = boxFor(chip, prev);
      if (fits(box)) kept = { slot: prev, box, cost: cost(prev, box) };
    }
    const choice = kept && best && kept.cost - best.cost < STAY ? kept : best;
    if (!choice) {
      out.push({ id: chip.id, x: 0, y: 0, leader: null, slot: "", visible: false });
      continue;
    }
    const { slot, box } = choice;
    placed.push(box);
    const displaced = slot.gap > GAPS[0] || slot.slide !== 0 || slot.flip;
    let leader: [Pt, Pt] | null = null;
    if (displaced) {
      const end = nearestOnBox(chip.at, box);
      const dx = end.x - chip.at.x, dy = end.y - chip.at.y, len = Math.hypot(dx, dy) || 1;
      leader = [{ x: chip.at.x + (dx / len) * MARKER_RADIUS, y: chip.at.y + (dy / len) * MARKER_RADIUS }, end];
    }
    out.push({ id: chip.id, x: box.left, y: box.top, leader, slot: slot.key, visible: true });
  }
  return out;
}

/** The chip's box for a slot: its near edge `gap` px past the marker's ring, slid `slide` px along the line. */
function boxFor(c: ChipRequest, s: Slot): Box {
  const sx = s.flip ? -c.side.x : c.side.x, sy = s.flip ? -c.side.y : c.side.y;
  const reach = Math.abs(sx) * (c.width / 2) + Math.abs(sy) * (c.height / 2);
  const d = MARKER_RADIUS + s.gap + reach;
  const cx = c.at.x + sx * d + c.along.x * s.slide, cy = c.at.y + sy * d + c.along.y * s.slide;
  return { left: cx - c.width / 2, top: cy - c.height / 2, right: cx + c.width / 2, bottom: cy + c.height / 2 };
}

const grow = (b: Box, n: number): Box => ({ left: b.left - n, top: b.top - n, right: b.right + n, bottom: b.bottom + n });
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const contains = (outer: Box, b: Box) => b.left >= outer.left && b.right <= outer.right && b.top >= outer.top && b.bottom <= outer.bottom;
const segmentBox = (a: Pt, b: Pt): Box => ({ left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) });

/** Liang–Barsky: whether any part of segment ab lies inside the box. */
export function segmentHitsBox(a: Pt, b: Pt, box: Box): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  const edges: [number, number][] = [[-dx, a.x - box.left], [dx, box.right - a.x], [-dy, a.y - box.top], [dy, box.bottom - a.y]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      t0 = Math.max(t0, r);
    } else {
      if (r < t0) return false;
      t1 = Math.min(t1, r);
    }
  }
  return t0 <= t1;
}

function circleHitsBox(c: { x: number; y: number; r: number }, b: Box): boolean {
  const x = Math.max(b.left, Math.min(c.x, b.right)), y = Math.max(b.top, Math.min(c.y, b.bottom));
  return (c.x - x) ** 2 + (c.y - y) ** 2 < c.r * c.r;
}

function nearestOnBox(p: Pt, b: Box): Pt {
  return { x: Math.max(b.left, Math.min(p.x, b.right)), y: Math.max(b.top, Math.min(p.y, b.bottom)) };
}

/** A screen direction for a compass bearing on a map turned to `mapBearing` (Mercator keeps angles). */
export function screenDirection(compass: number, mapBearing: number): Pt {
  const r = ((compass - mapBearing) * Math.PI) / 180;
  return { x: Math.sin(r), y: -Math.cos(r) };
}

/** The two sides of a line running along `along` on screen: station names to its left, chips to its right (travel SF → Gilroy). */
export function sidesOf(along: Pt): { names: Pt; chips: Pt } {
  return { names: { x: along.y, y: -along.x }, chips: { x: -along.y, y: along.x } };
}

/**
 * The MapLibre text-anchor that puts a label on the side `dir` points to, and where a radial offset of `radial` ems
 * then moves the anchor point (diagonals split the offset between both axes).
 */
export function labelAnchor(dir: Pt, radial = 0.75): { anchor: string; offset: [number, number] } {
  const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI; // 0 = right, 90 = down
  const anchors = ["left", "top-left", "top", "top-right", "right", "bottom-right", "bottom", "bottom-left"];
  const i = ((Math.round(angle / 45) % 8) + 8) % 8;
  const k = i % 2 === 1 ? radial / Math.SQRT2 : radial;
  const unit = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][i];
  return { anchor: anchors[i], offset: [unit[0] * k, unit[1] * k] };
}
