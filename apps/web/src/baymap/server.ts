// The network as the map page needs it, at build time: the lines and stations (with their rank) of every system
// without the feed's ids and stop lists, which side of Caltrain each line runs on, and a thinned copy for the first-paint SVG.
// Server-only: it imports the whole network file, so only Astro frontmatter and /map/network.json may import it.
import raw from "@caltrip/data/generated/network.json";
import { SYSTEM_DEFAULT_ON, SYSTEMS, type Network, type StationRank, type SystemId } from "@caltrip/data/network";
import type { LngLat } from "../map/model";
import { RING, type Extents } from "./camera";
import { distance } from "../map/geo";
import { measure, type Measured } from "./along";
import { byKeyName, swatchColor } from "./network";

export interface PageLine {
  id: string;
  system: SystemId;
  name: string;
  /** `"#rrggbb"`, or `""` where the agency publishes none: drawn in its system's token. */
  color: string;
  shape: LngLat[];
  side: -1 | 0 | 1;
  /**
   * Its place across its system's lines with that system alone, in the key's order, in 5 px steps from the line's
   * centreline (`soloPlaces`): -1.5, -0.5, 0.5, 1.5 for four lines, or half a place to one side.
   */
  slot: number;
  /** Which hand its place goes on with its system alone: 1, or -1 to keep off a line it shares track with (`soloPlaces`). */
  facing: 1 | -1;
  /** The network file's length of `shape` (the live service's `alongM` is measured on the same shape). */
  lengthM: number;
  /** Its stops in travel order, each an index into `stations`: the pane lists a system's stations by line from it. */
  stops: number[];
}
export interface PageStation {
  id: string;
  system: SystemId;
  name: string;
  at: LngLat;
  /** The network file's rank (0 most prominent): the map shows marks and names by it as a rider zooms in (labels.ts). */
  rank: StationRank;
  /**
   * The lines that stop here and where: `[index into lines, metres along it]`. From each line's stop list; for a
   * platform no stop list names (Muni's other-direction platforms, #225), the lines running within 60 m. With its
   * system on alone, the station's mark sits on each of these lines, where the line is drawn (soloStops.ts).
   */
  on: [line: number, alongM: number][];
  /** The other systems a rider can change to here, in the systems' order (`changesOf`): the pane's station list says them. */
  change: SystemId[];
  /**
   * For a platform no stop list names: the index (into `stations`) of the stop on one of its lines within 120 m along
   * it, which is the same stop's other platform (Muni's "Metro Castro Station/Outbound" beside ".../Downtown"). With
   * its system on alone the pair is drawn once, as the listed stop.
   */
  twin?: number;
}
export interface PageNetwork {
  about: Network["about"];
  lines: PageLine[];
  stations: PageStation[];
  interchanges: Record<string, SystemId[]>;
  /** Systems with no lines in this week's data: their rows say so and can't be switched on. */
  empty: SystemId[];
  /**
   * Each system's usual distance between one stop and the next, in metres (`spacingOf`): with a system on alone, how
   * far in a rider zooms before each rank of its stations shows (labels.ts › soloRow).
   */
  spacing: Partial<Record<SystemId, number>>;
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

/** Lines this close are on the same track: two agencies' shapes of one track can lie a few tens of metres apart. */
const SAME_TRACK_METRES = 60;
/** ...and running within about 25° of each other, either way round: lines that cross (the T under the J) are not. */
const PARALLEL_COS = 0.9;

/**
 * Metres of `line` on the same track as `other`, by whether `other` runs the same way there or the other way round.
 * Points every 25 m along `line` vote, each for the 25 m around it.
 */
export function sharedTrack(line: LngLat[], other: LngLat[]): { same: number; opposite: number } {
  let same = 0, opposite = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], [dx, dy] = local(a, line[i]);
    if (!dx && !dy) continue;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SAMPLE_METRES)), piece = Math.hypot(dx, dy) / steps;
    for (let k = 0; k < steps; k++) {
      const p: LngLat = [a[0] + ((line[i][0] - a[0]) * (k + 0.5)) / steps, a[1] + ((line[i][1] - a[1]) * (k + 0.5)) / steps];
      let best = Infinity, cos = 0;
      for (let j = 1; j < other.length; j++) {
        const [bx, by] = local(other[j - 1], other[j]), [px, py] = local(other[j - 1], p);
        const len2 = bx * bx + by * by;
        const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
        const d = Math.hypot(px - bx * t, py - by * t);
        if (d < best) (best = d), (cos = len2 ? (dx * bx + dy * by) / Math.sqrt(len2 * (dx * dx + dy * dy)) : 0);
      }
      if (best > SAME_TRACK_METRES || Math.abs(cos) < PARALLEL_COS) continue;
      if (cos > 0) same += piece;
      else opposite += piece;
    }
  }
  return { same, opposite };
}

/** Where the middle of a system's lines may sit, in places off its centreline: centred first, else half a place either way. */
const SHIFTS = [0, -0.5, 0.5];
/**
 * Metres on top that one offset per line can't help, where shapes turn into a terminus (the Capitol Corridor's few
 * hundred at San José): under this, a system's lines stay centred.
 */
const BEARABLE_METRES = 1000;

/**
 * Each line's place with its system alone: its `slot` and its `facing`. Its lines sit side by side in the key's order
 * (byKeyName), each `slot × facing × 5 px` to the right of its own direction (lineFeatures), so two that share track the
 * opposite way round mirror onto one place: ACE runs Stockton to San José and the Capitol Corridor San José north, and
 * between San José and Fremont one was drawn over the other. System by system, in the key's order, each line faces 1
 * unless that puts it on top of a line already placed and facing -1 puts it on top of less. The slots are centred on
 * the line, one place apart, unless that leaves a line on top of another whichever way it faces: a ferry that goes
 * out along another's route and back along it too (the Triangle over Angel Island's) can't keep off a line whose
 * slot is its own mirrored. Then the whole set moves half a place to the side that puts least on top. Lines that
 * never land on another keep facing 1.
 */
export function soloPlaces(lines: { id: string; system: SystemId; name: string; shape: LngLat[] }[]): Map<string, { slot: number; facing: 1 | -1 }> {
  const out = new Map<string, { slot: number; facing: 1 | -1 }>();
  for (const system of new Set(lines.map((l) => l.system))) {
    const mine = lines.filter((l) => l.system === system).sort(byKeyName);
    // Metres of each line on the same track as each line before it, either way round.
    const shared = mine.map((l, i) => mine.slice(0, i).map((p) => sharedTrack(l.shape, p.shape)));
    let best: { over: number; places: { slot: number; facing: 1 | -1 }[] } | null = null;
    for (const shift of SHIFTS) {
      const places: { slot: number; facing: 1 | -1 }[] = [];
      let over = 0;
      mine.forEach((_, i) => {
        const slot = i - (mine.length - 1) / 2 + shift;
        // Metres on top of a placed line: the same place where they run the same way, the mirrored one where they don't.
        const onTop = (f: 1 | -1) => shared[i].reduce((m, s, j) => {
          const place = places[j].slot * places[j].facing;
          return m + (slot * f === place ? s.same : 0) + (slot * f === -place ? s.opposite : 0);
        }, 0);
        const facing = onTop(-1) < onTop(1) ? -1 : 1;
        over += onTop(facing);
        places.push({ slot, facing });
      });
      if (!best || over < best.over) best = { over, places };
      // Centred, unless that leaves more on top than shapes turning into a terminus do.
      if (shift === 0 && over < BEARABLE_METRES) break;
    }
    mine.forEach((l, i) => out.set(l.id, best!.places[i]));
  }
  return out;
}

/** A platform this close to a line's shape is on it, where no stop list names the platform. */
const ON_LINE_METRES = 60;
/** Two platforms of one stop, listed as two stops: closer than this they aren't a gap between stops. */
const SAME_STOP_METRES = 60;
/** A platform this close along a line to one of the line's listed stops is that stop's other platform. */
const TWIN_METRES = 120;
/** A station of another system this close is a place to change (tools/map/lib/network.mjs › INTERCHANGE_METRES). */
const CHANGE_METRES = 450;

/** The nearest point of a measured line to `p`: how far away it is and how far along, in metres. */
export function nearestOn(m: Measured, p: LngLat): { d: number; alongM: number } {
  let best = { d: Infinity, alongM: 0 };
  for (let i = 1; i < m.shape.length; i++) {
    const [bx, by] = local(m.shape[i - 1], m.shape[i]), [px, py] = local(m.shape[i - 1], p);
    const len2 = bx * bx + by * by;
    const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    const d = Math.hypot(px - bx * t, py - by * t);
    if (d < best.d) best = { d, alongM: m.at[i - 1] + (m.at[i] - m.at[i - 1]) * t };
  }
  return best;
}

/**
 * A system's usual distance from one stop to the next: the median over every pair of stops that follow each other on
 * one of its lines (two platforms of one stop aside). Whole metres; undefined for a system with no such pair.
 */
export function spacingOf(lines: { stops: { alongM: number }[] }[]): number | undefined {
  const gaps: number[] = [];
  for (const l of lines) for (let i = 1; i < l.stops.length; i++) if (l.stops[i].alongM - l.stops[i - 1].alongM >= SAME_STOP_METRES) gaps.push(l.stops[i].alongM - l.stops[i - 1].alongM);
  gaps.sort((a, b) => a - b);
  return gaps.length ? Math.round(gaps[gaps.length >> 1]) : undefined;
}

/**
 * The other systems a rider can change to at each station, by station id, as the network builder ranks a place to
 * change (tools/map/lib/network.mjs › ranks): Caltrain's are the file's `interchanges`; another system's station
 * changes to each system with a station within 450 m, and to Caltrain where a Caltrain station that lists its system
 * is within 450 m or has it as that system's nearest (the hand list's additions).
 */
export function changesOf(n: Network): Map<string, SystemId[]> {
  const found = new Map<string, Set<SystemId>>();
  const add = (id: string, to: SystemId) => found.set(id, (found.get(id) ?? new Set()).add(to));
  const caltrain = n.systems.find((s) => s.id === "caltrain")?.stations ?? [];
  const others = n.systems.filter((s) => s.id !== "caltrain");
  for (const s of others) {
    for (const x of s.stations) {
      const p: LngLat = [x.lon, x.lat];
      for (const o of others) if (o !== s && o.stations.some((y) => distance(p, [y.lon, y.lat]) <= CHANGE_METRES)) add(x.id, o.id);
      if (caltrain.some((c) => (n.interchanges[c.id] ?? []).includes(s.id) && distance(p, [c.lon, c.lat]) <= CHANGE_METRES)) add(x.id, "caltrain");
    }
  }
  for (const c of caltrain) {
    for (const id of n.interchanges[c.id] ?? []) {
      add(c.id, id);
      const near = (others.find((s) => s.id === id)?.stations ?? [])
        .map((x) => [x.id, distance([c.lon, c.lat], [x.lon, x.lat])] as const)
        .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];
      if (near) add(near[0], "caltrain");
    }
  }
  return new Map([...found].map(([id, set]) => [id, SYSTEMS.filter((sys) => set.has(sys))]));
}

/** The page's network from the weekly file: no route or stop ids; each line's stops as indexes into the stations. */
export function pageNetworkFrom(n: Network): PageNetwork {
  const caltrain = n.systems.find((s) => s.id === "caltrain")?.lines[0]?.shape as LngLat[] | undefined;
  const place = soloPlaces(n.systems.flatMap((s) => s.lines.map((l) => ({ id: l.id, system: s.id, name: l.name, shape: l.shape as LngLat[] }))));
  const lines: PageLine[] = [];
  const stations: PageStation[] = [];
  const change = changesOf(n);
  const spacing: PageNetwork["spacing"] = {};
  for (const s of n.systems) {
    const gap = spacingOf(s.lines);
    if (gap) spacing[s.id] = gap;
    const first = lines.length, index = new Map(s.stations.map((st, i) => [st.id, stations.length + i]));
    const on = new Map<string, [number, number][]>();
    for (const l of s.lines) {
      const shape = l.shape as LngLat[];
      // `side` is where to nudge the line in its own direction: away from Caltrain, so the opposite of the side
      // Caltrain lies on, seen from this line.
      const side = s.id === "caltrain" || !caltrain ? 0 : ((-sideOf(caltrain, shape) || 0) as -1 | 0 | 1);
      const { slot, facing } = place.get(l.id) ?? { slot: 0, facing: 1 };
      for (const stop of l.stops) on.set(stop.station, [...(on.get(stop.station) ?? []), [lines.length, stop.alongM]]);
      lines.push({ id: l.id, system: s.id, name: l.name, color: l.color, shape, side, slot, facing, lengthM: l.lengthM, stops: l.stops.flatMap((stop) => index.get(stop.station) ?? []) });
    }
    const measured = s.lines.map((l) => measure(l.shape as LngLat[]));
    for (const st of s.stations) {
      const at: LngLat = [st.lon, st.lat];
      const listed = on.get(st.id);
      // A platform no line's stop list names is on the lines that run past it, and the twin of the nearest listed stop there.
      const beside = listed ? [] : measured.flatMap((m, i): [number, number][] => {
        const near = nearestOn(m, at);
        return near.d <= ON_LINE_METRES ? [[first + i, Math.round(near.alongM)]] : [];
      });
      let twin: { station: number; d: number } | undefined;
      for (const [line, alongM] of beside) {
        for (const stop of s.lines[line - first].stops) {
          const d = Math.abs(stop.alongM - alongM), station = index.get(stop.station);
          if (d <= TWIN_METRES && station !== undefined && (!twin || d < twin.d)) twin = { station, d };
        }
      }
      stations.push({ id: st.id, system: s.id, name: st.name, at, rank: st.rank, on: listed ?? beside, change: change.get(st.id) ?? [], ...(twin && { twin: twin.station }) });
    }
  }
  const withLines = new Set(lines.map((l) => l.system));
  return { about: n.about, lines, stations, interchanges: n.interchanges, empty: SYSTEMS.filter((id) => !withLines.has(id)), spacing };
}

let cached: PageNetwork | null = null;
/** What /map/network.json serves. */
export function pageNetwork(): PageNetwork {
  return (cached ??= pageNetworkFrom(NETWORK));
}

/** Each system's 511 operator ids, from the network file: how a connection card is matched to its system (area.tsx). */
export function systemOperators(): Partial<Record<SystemId, string[]>> {
  return Object.fromEntries(NETWORK.systems.map((s) => [s.id, s.operators]));
}

/** Caltrain station id → the systems a rider can change to there. Small: passed to the island as a prop. */
export function interchanges(): Record<string, SystemId[]> {
  return NETWORK.interchanges;
}

/**
 * Each system's lines by name and colour for its key (Caltrain's has none), in the order they sit side by side with
 * the system on alone (byKeyName). A line with no colour of its own shows its system's token, as the map draws it.
 */
export function systemLines(n: PageNetwork = pageNetwork()): Partial<Record<SystemId, { name: string; color: string }[]>> {
  const out: Partial<Record<SystemId, { name: string; color: string }[]>> = {};
  for (const l of [...n.lines].sort(byKeyName)) if (l.system !== "caltrain") (out[l.system] ??= []).push({ name: l.name, color: swatchColor(l.system, l.color) });
  return out;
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
