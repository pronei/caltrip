// The stop marks of the Lines diagram for a drawn set: one per drawn join or standalone station, with its bar at
// Lines and Every stop, its bar on the trunk at Whole network, its tick, and its 44px target at each size.
import type { SystemId } from "@caltrip/data/network";
import {
  buildOffsetSegments,
  markGeometry,
  SCALE,
  SIZES,
  type DiagramModel,
  type DiagramSize,
  type MarkGeometry,
} from "./model";
import type { PlacedName } from "./names";

/** A touch target's side in screen px (`--ct-target`). */
export const TARGET_PX = 44;

export interface HitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Mark {
  key: string;
  /** Station index of the member whose name is written (a join's named member). */
  primary: number;
  primaryId: string;
  system: SystemId;
  /** Drawn member station indexes (two or more for a drawn join). */
  members: number[];
  /** "<id> <id>" for a drawn join. */
  joinIds?: string;
  /** The Caltrain member's id: the mark is a link to its Area. */
  caltrainId?: string;
  big: boolean;
  /** A street stop drawn as a tick at Lines (named only at Every stop). */
  isTick: boolean;
  /** The bar (or dot) across its lanes at Lines, Every stop, and Whole network with one system on. */
  lane: MarkGeometry;
  /** The bar on the trunk at Whole network. */
  trunk: MarkGeometry;
  /** True where the Whole network mark differs from the lanes' one (it sits on a trunk). */
  inBundle: boolean;
  /** A tick's short stroke beside its line, for ticks. */
  tick?: [[number, number], [number, number]];
  /**
   * Its target at each size, in user units (`--ct-target`, board 23). A Caltrain link's: 44px across its line, clipped
   * along it halfway to the next Caltrain stop. Every other mark's: 44px each way round its bar, clipped halfway to
   * any other mark's middle that would fall in it, so no target holds another station's mark.
   */
  hit: Record<DiagramSize, HitRect>;
}

/** The mark as it is drawn at `size`: on its trunk at Whole network, where it has one. */
const shapeAt = (mk: Pick<Mark, "lane" | "trunk" | "inBundle">, size: DiagramSize): MarkGeometry => (size === "network" && mk.inBundle ? mk.trunk : mk.lane);

/**
 * A target `half` user units each way round a mark's bar `g`, its side cut halfway to each other middle in `others`
 * that would fall inside, on the axis that middle is furthest along; never inside the bar itself.
 */
export function hitAround(g: MarkGeometry, half: number, others: Iterable<readonly [number, number]>): HitRect {
  const bx0 = Math.min(g.a[0], g.b[0]), bx1 = Math.max(g.a[0], g.b[0]);
  const by0 = Math.min(g.a[1], g.b[1]), by1 = Math.max(g.a[1], g.b[1]);
  let x0 = Math.min(g.cx - half, bx0), x1 = Math.max(g.cx + half, bx1);
  let y0 = Math.min(g.cy - half, by0), y1 = Math.max(g.cy + half, by1);
  for (const [ox, oy] of others) {
    if (ox < x0 || ox > x1 || oy < y0 || oy > y1) continue;
    const dx = ox - g.cx, dy = oy - g.cy;
    if (!dx && !dy) continue;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0) x1 = Math.max(bx1, (g.cx + ox) / 2);
      else x0 = Math.min(bx0, (g.cx + ox) / 2);
    } else if (dy > 0) y1 = Math.max(by1, (g.cy + oy) / 2);
    else y0 = Math.min(by0, (g.cy + oy) / 2);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

const SIDE_VEC: Record<string, [number, number]> = {
  N: [0, -1],
  NE: [0.7, -0.7],
  E: [1, 0],
  SE: [0.7, 0.7],
  S: [0, 1],
  SW: [-0.7, 0.7],
  W: [-1, 0],
  NW: [-0.7, -0.7],
};

/** The short tick beside the single stopping line at station `stIdx`, on its name's side. */
function tickSegment(m: DiagramModel, stIdx: number, drawn: ReadonlySet<string>): [[number, number], [number, number]] {
  const st = m.stations[stIdx]!;
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const stop = line.stops.find((x) => x.station === stIdx);
    if (!stop) continue;
    for (const seg of buildOffsetSegments(m, line, drawn, false)) {
      if (stop.s < seg.s0 - 0.1 || stop.s > seg.s1 + 0.1) continue;
      const t = (stop.s - seg.s0) / Math.max(1e-4, seg.s1 - seg.s0);
      const px = seg.start[0] + (seg.end[0] - seg.start[0]) * t;
      const py = seg.start[1] + (seg.end[1] - seg.start[1]) * t;
      const nx = -seg.uy;
      const ny = seg.ux;
      const sv = SIDE_VEC[st.side] ?? [nx, ny];
      const sign = sv[0] * nx + sv[1] * ny >= 0 ? 1 : -1;
      const len = st.system === "caltrain" ? 6 : 5;
      return [
        [px, py],
        [px + nx * sign * len, py + ny * sign * len],
      ];
    }
  }
  return [
    [st.x, st.y],
    [st.x + 5, st.y],
  ];
}

/** Every drawn station's mark: Caltrain's links first, in the line's order from San Francisco, then the rest. */
export function buildMarks(m: DiagramModel, drawn: ReadonlySet<string>, names: readonly PlacedName[]): Mark[] {
  const servedByDrawn = new Set<number>();
  for (const l of m.lines) if (drawn.has(l.id)) for (const st of l.stops) servedByDrawn.add(st.station);
  const nameById = new Map(names.map((n) => [n.id, n]));

  const handled = new Set<number>();
  const marks: Mark[] = [];
  for (let i = 0; i < m.stations.length; i++) {
    if (!servedByDrawn.has(i) || handled.has(i)) continue;
    const st = m.stations[i]!;
    let members = [i];
    if (st.join !== undefined) {
      const group = m.joins[st.join]!.filter((idx) => servedByDrawn.has(idx));
      if (group.length >= 2) members = group;
    }
    for (const idx of members) handled.add(idx);
    const primary = m.stations[members[0]!]!;
    const nm = nameById.get(primary.id);
    const isJoin = members.length >= 2;
    const isTick = !isJoin && nm?.from === "stops";
    const lane = markGeometry(m, members, drawn, false);
    const trunk = markGeometry(m, members, drawn, true);
    const same =
      Math.abs(lane.a[0] - trunk.a[0]) < 0.01 &&
      Math.abs(lane.a[1] - trunk.a[1]) < 0.01 &&
      Math.abs(lane.b[0] - trunk.b[0]) < 0.01 &&
      Math.abs(lane.b[1] - trunk.b[1]) < 0.01;
    const caltrainMember = members.map((idx) => m.stations[idx]!).find((x) => x.system === "caltrain");
    marks.push({
      hit: {} as Record<DiagramSize, HitRect>,
      key: primary.id,
      primary: members[0]!,
      primaryId: primary.id,
      system: primary.system,
      members,
      ...(isJoin ? { joinIds: members.map((idx) => m.stations[idx]!.id).join(" ") } : {}),
      ...(caltrainMember ? { caltrainId: caltrainMember.id } : {}),
      big: Boolean(nm?.big),
      isTick,
      lane,
      trunk,
      inBundle: !same,
      ...(isTick ? { tick: tickSegment(m, i, drawn) } : {}),
    });
  }

  // Caltrain's links in the line's order (the keyboard's order without script), each target clipped along the line
  // halfway to its neighbouring Caltrain stops so no target covers another stop's mark.
  const caltrain = m.lines.find((l) => l.id === "caltrain" && drawn.has(l.id));
  const links: Mark[] = [];
  if (caltrain) {
    const byCaltrainId = new Map(marks.filter((mk) => mk.caltrainId).map((mk) => [mk.caltrainId!, mk]));
    const stops = caltrain.stops.map((s) => m.stations[s.station]!);
    stops.forEach((st, k) => {
      const mk = byCaltrainId.get(st.id);
      if (!mk) return;
      const up = k > 0 ? (stops[k - 1]!.y + st.y) / 2 : -Infinity;
      const down = k + 1 < stops.length ? (st.y + stops[k + 1]!.y) / 2 : Infinity;
      const hit = {} as Record<DiagramSize, HitRect>;
      for (const size of SIZES) {
        const half = TARGET_PX / 2 / SCALE[size];
        // 44px across, or the whole mark where a joined mark is wider; along the line, halfway to each neighbour.
        const x0 = Math.min(mk.lane.cx - half, mk.lane.a[0], mk.lane.b[0]);
        const x1 = Math.max(mk.lane.cx + half, mk.lane.a[0], mk.lane.b[0]);
        const y0 = Math.max(mk.lane.cy - half, up);
        const y1 = Math.min(mk.lane.cy + half, down);
        hit[size] = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      }
      mk.hit = hit;
      links.push(mk);
    });
  }
  const linkSet = new Set(links);
  // Every other mark's target, at each size from where it is drawn at that size.
  for (const size of SIZES) {
    const half = TARGET_PX / 2 / SCALE[size];
    const middles = marks.map((mk) => {
      const g = shapeAt(mk, size);
      return [g.cx, g.cy] as const;
    });
    marks.forEach((mk, k) => {
      if (linkSet.has(mk)) return;
      mk.hit[size] = hitAround(shapeAt(mk, size), half, middles.filter((_, j) => j !== k));
    });
  }
  return [...links, ...marks.filter((mk) => !linkSet.has(mk))];
}
