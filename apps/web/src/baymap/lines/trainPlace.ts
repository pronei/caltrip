// Where a train sits on the Lines diagram (WP31, item 1). The live view says which two stops a train is between and
// how far along its line it is in metres; the diagram's line runs between the same two stops, so the train sits that
// far between them on the drawing: between its previous and next stop as far along as ../moving.ts › alongAt puts it
// between their two alongM, on the stop it stands at, or at its next stop when it has not been seen to leave one.
// A Caltrain train the view gives no stop at all (the timetable's: ../network.ts › timetableVehicles gives it only its
// metres) sits where the island itself puts it on the map, between the two stations its MapVehicle names, as far from
// the first as its fraction. Nothing else is placed that the view doesn't place: a train with no stop the diagram has
// is left off it. Pure.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { alongAt } from "../moving";
import { pointAt, type DiagramLine, type DiagramModel, type DiagramSize } from "./model";

/** Each line's stops by station id: every `s` it is at along the line (a loop calls at a station twice). */
type StopIndex = { line: DiagramLine; at: Map<string, number[]> };
const indexMemo = new WeakMap<DiagramModel, Map<string, StopIndex>>();

function stopIndex(m: DiagramModel): Map<string, StopIndex> {
  let idx = indexMemo.get(m);
  if (!idx) {
    idx = new Map();
    for (const line of m.lines) {
      const at = new Map<string, number[]>();
      for (const stop of line.stops) {
        const id = m.stations[stop.station]?.id;
        if (id) at.set(id, [...(at.get(id) ?? []), stop.s]);
      }
      idx.set(line.id, { line, at });
    }
    indexMemo.set(m, idx);
  }
  return idx;
}

/**
 * The previous and next stop's places on the line: of each one's calls, the pair nearest each other that runs the
 * train's way (toward the line's end, or its start when `reverse`), or the nearest pair either way if none does.
 */
function between(prev: number[], next: number[], reverse: boolean): [number, number] {
  let best: [number, number] | null = null, bestD = Infinity, any: [number, number] = [prev[0]!, next[0]!], anyD = Infinity;
  for (const a of prev) {
    for (const b of next) {
      const d = Math.abs(b - a);
      if (d < anyD) [any, anyD] = [[a, b], d];
      if ((reverse ? b <= a : b >= a) && d < bestD) [best, bestD] = [[a, b], d];
    }
  }
  return best ?? any;
}

/**
 * Where the island puts a train on the map (../../map/model.ts › MapVehicle, @caltrip/data › VehiclePosition): the two
 * stations it is between in travel order, the same one twice at a station, and 0 at the first to 1 at the second.
 */
export type IslandPlace = { between: readonly [string, string]; fraction?: number };

/**
 * Where a vehicle is on its line, in user units along DiagramLine.points: between prev and next by alongAt
 * (../moving.ts) over their two alongM; on the stop it stands at; at its next stop with no prev (at its last with no
 * next); with none of those, where `island` puts it (a Caltrain train only the timetable places); null if its line or
 * those stops aren't in the model, or nothing gives it a stop at all.
 */
export function trainS(m: DiagramModel, v: NetworkVehicle, now: number, island?: IslandPlace | null): { line: string; s: number } | null {
  const ix = stopIndex(m).get(v.line);
  if (!ix) return null;
  const prev = v.prev ? ix.at.get(v.prev.station) : undefined;
  const next = v.next ? ix.at.get(v.next.station) : undefined;
  const standing = v.standing ? ix.at.get(v.standing) : undefined;
  if (standing) {
    // A loop's terminal: the call nearest the stop it came from or goes to.
    const near = prev ?? next;
    const s = near ? standing.reduce((a, b) => (Math.abs(b - near[0]!) < Math.abs(a - near[0]!) ? b : a)) : standing[0]!;
    return { line: v.line, s };
  }
  if (v.prev && v.next && prev && next) {
    const [a, b] = between(prev, next, Boolean(v.reverse));
    const span = v.next.alongM - v.prev.alongM;
    const f = span === 0 ? 1 : Math.min(1, Math.max(0, (alongAt(v, now) - v.prev.alongM) / span));
    return { line: v.line, s: a + (b - a) * f };
  }
  // Not yet seen to leave a stop: it waits at its next. Past its last stop, with none to come: at that one.
  if (!v.prev && next) return { line: v.line, s: next[0]! };
  if (!v.next && prev) return { line: v.line, s: prev[prev.length - 1]! };
  // The view names no stop (only its metres): where the island has it, between its two stations.
  if (!v.prev && !v.next && !v.standing && island) {
    const [from, to] = island.between;
    const a = ix.at.get(from), b = ix.at.get(to);
    if (!a || !b) return null;
    if (from === to) return { line: v.line, s: a[0]! };
    const [sa, sb] = between(a, b, Boolean(v.reverse));
    const f = Math.min(1, Math.max(0, island.fraction ?? 0));
    return { line: v.line, s: sa + (sb - sa) * f };
  }
  return null;
}

/** The same as a point of the drawing (user units at the Lines size; ./model.ts › SCALE for the others), or null when its line isn't drawn. */
export function trainXY(
  m: DiagramModel,
  v: NetworkVehicle,
  o: { drawn: ReadonlySet<string>; size: DiagramSize; now: number; island?: IslandPlace | null },
): { x: number; y: number } | null {
  const at = trainS(m, v, o.now, o.island);
  if (!at || !o.drawn.has(at.line)) return null;
  const p = pointAt(m, at.line, at.s, o);
  return p ? { x: p.x, y: p.y } : null;
}
