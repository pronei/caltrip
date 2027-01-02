/**
 * Questions riders ask of the published schedule: what leaves next, where it
 * stops, what it costs, where trains should be. Takes the compact JSON so the
 * same code runs at build time, in tests and in `services/live`'s fixtures.
 */
import { fareBetween } from "../core/fares.ts";
import { mergeDepartures, type ScheduledDeparture } from "../live/merge.ts";
import { caltrainFares } from "./caltrain-fares.ts";
import { firstDeparture, lastDeparture, nextTrips, runsOn, type PairTrip } from "./pair.ts";
import { localParts, previousDate, toLocalIso, toMinutes } from "../time.ts";
import type { Departure, Direction, Fare, RealtimeSnapshot, ScheduleData, ScheduleTrain, Station, TrainStop, VehiclePosition } from "../types.ts";

export interface DeparturesOptions {
  /** Only trains in this direction (a station board's direction control). */
  direction?: Direction;
  /** Real-time layer to merge: the 511 client's snapshot or the fixture replay. */
  realtime?: RealtimeSnapshot;
  /** Also return trains that left in the last N minutes, marked `departed`. Default 0. */
  departedWithin?: number;
  limit?: number;
}

export interface Schedule {
  data: ScheduleData;
  /** North to south. */
  stations: Station[];
  station(id: string): Station | undefined;
  /** Calendar ids running on a date ("2026-10-22"). */
  calendarsOn(date: string): Set<string>;
  trainsOn(date: string): ScheduleTrain[];
  /** A train by number; with `date`, the one running that day. */
  train(number: number, date?: string): ScheduleTrain | undefined;
  /**
   * Trains from `from` (to `to`, when given) leaving at or after `at`, in
   * scheduled order. `at` is any moment; the service day is worked out in the
   * agency's time zone, including after-midnight trains of the day before.
   */
  departures(from: string, to: string | null, at: Date | string, opts?: DeparturesOptions): Departure[];
  /** The stops after `from` up to and including `to`. */
  stopsBetween(train: number | ScheduleTrain, from: string, to: string): TrainStop[];
  /** Adult Clipper fare from the GTFS fare tables. */
  fare(from: string, to: string): Fare;
  /** Where each running train should be by the timetable, interpolated along its shape. */
  positionsAt(at: Date | string): VehiclePosition[];
  /** Trains from `from` to `to` leaving at or after `at`, across service days (pair.ts). */
  nextTrips(from: string, to: string, at: Date | string, opts?: { departedWithin?: number; limit?: number }): PairTrip[];
  /** Tonight's last train from `from` to `to`: the last of the service day in effect at `at`, even if it has gone. */
  lastDeparture(from: string, to: string, at: Date | string): PairTrip | undefined;
  /** When service resumes: the first train of the next service day starting at or after `at`. */
  firstDeparture(from: string, to: string, at: Date | string): PairTrip | undefined;
}

type Point = [number, number];
const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

function metres(a: Point, b: Point): number {
  const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2));
  const y = rad(b[1] - a[1]);
  return Math.hypot(x, y) * R;
}

function bearing(a: Point, b: Point): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

interface Line {
  points: Point[];
  /** Cumulative distance in metres at each point. */
  along: number[];
}

function line(points: Point[]): Line {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1]! + metres(points[i - 1]!, points[i]!));
  return { points, along };
}

/** Distance along `l` of the point nearest to `p`. */
function project(l: Line, p: Point): number {
  let best = Infinity, at = 0;
  const kx = Math.cos(rad(p[1]));
  for (let i = 1; i < l.points.length; i++) {
    const a = l.points[i - 1]!, b = l.points[i]!;
    const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1];
    const px = (p[0] - a[0]) * kx, py = p[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
    const d = Math.hypot(px - t * dx, py - t * dy);
    if (d < best) { best = d; at = lerp(l.along[i - 1]!, l.along[i]!, t); }
  }
  return at;
}

/** Point and heading at distance `d` along `l`. */
function pointAt(l: Line, d: number): { p: Point; heading: number } {
  let i = 1;
  while (i < l.along.length - 1 && l.along[i]! < d) i++;
  const a = l.points[i - 1]!, b = l.points[i]!;
  const span = l.along[i]! - l.along[i - 1]!;
  const t = span ? Math.max(0, Math.min(1, (d - l.along[i - 1]!) / span)) : 0;
  return { p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], heading: bearing(a, b) };
}

export function createSchedule(data: ScheduleData): Schedule {
  const stations: Station[] = data.stations.map((s) => ({
    id: s.id,
    name: s.name,
    short: s.short,
    zone: s.zone,
    lat: s.lat,
    lon: s.lon,
    express: s.express,
    facilities: {},
    provenance: "schedule",
  }));
  const stationById = new Map(stations.map((s) => [s.id, s]));
  const need = (id: string) => {
    const s = stationById.get(id);
    if (!s) throw new Error(`Unknown station "${id}"`);
    return s;
  };

  const calendarCache = new Map<string, Set<string>>();
  function calendarsOn(date: string): Set<string> {
    let set = calendarCache.get(date);
    if (set) return set;
    set = new Set();
    for (const [id, c] of Object.entries(data.calendars)) if (runsOn(c, date)) set.add(id);
    calendarCache.set(date, set);
    return set;
  }

  const trainsOn = (date: string) => {
    const active = calendarsOn(date);
    return data.trains.filter((t) => active.has(t.calendarId));
  };

  function train(number: number, date?: string): ScheduleTrain | undefined {
    const pool = date ? trainsOn(date) : data.trains;
    const matches = pool.filter((t) => t.number === number);
    // Without a date prefer the year-round timetable over one-off calendars.
    return matches.find((t) => data.calendars[t.calendarId]?.start) ?? matches[0];
  }

  /** The service days `at` can belong to, with `at` as minutes on each. */
  function serviceDays(at: Date | string) {
    const p = localParts(at, data.timezone);
    return [
      { date: p.date, minutes: p.minutes },
      { date: previousDate(p.date), minutes: p.minutes + 1440 },
    ];
  }

  function departures(from: string, to: string | null, at: Date | string, opts: DeparturesOptions = {}): Departure[] {
    need(from);
    if (to !== null) need(to);
    const window = opts.departedWithin ?? 0;
    const days = serviceDays(at);
    const nowOn = new Map(days.map((d) => [d.date, d.minutes]));
    const rows: (ScheduledDeparture & { sortKey: number })[] = [];
    for (const [dayIndex, day] of days.entries()) {
      for (const t of trainsOn(day.date)) {
        if (opts.direction && t.direction !== opts.direction) continue;
        const i = t.stops.findIndex((s) => s.stationId === from);
        if (i < 0 || i === t.stops.length - 1) continue;
        if (to !== null && t.stops.findIndex((s, j) => j > i && s.stationId === to) < 0) continue;
        const dep = toMinutes(t.stops[i]!.departs);
        // Generous pre-filter; real-time delay can keep an earlier train on the board.
        if (dep < day.minutes - window - 180) continue;
        rows.push({ train: t, from, ...(to !== null ? { to } : {}), serviceDate: day.date, sortKey: dep - dayIndex * 1440 });
      }
    }
    rows.sort((a, b) => a.sortKey - b.sortKey || a.train.number - b.train.number);
    const merged = mergeDepartures(rows, opts.realtime, (date) => nowOn.get(date)!);
    const out = merged.filter((d, i) => {
      if (d.status !== "departed") return true;
      const dep = rows[i]!.sortKey + (d.delayMinutes ?? 0);
      return window > 0 && dep >= days[0]!.minutes - window;
    });
    return opts.limit === undefined ? out : out.slice(0, opts.limit);
  }

  function stopsBetween(t: number | ScheduleTrain, from: string, to: string): TrainStop[] {
    const tr = typeof t === "number" ? train(t) : t;
    if (!tr) throw new Error(`Unknown train ${t}`);
    const i = tr.stops.findIndex((s) => s.stationId === from);
    const j = tr.stops.findIndex((s, k) => k > i && s.stationId === to);
    if (i < 0 || j < 0) throw new Error(`Train ${tr.number} does not run ${from} → ${to}`);
    return tr.stops.slice(i + 1, j + 1);
  }

  function fare(from: string, to: string): Fare {
    const [a, b] = [need(from).zone, need(to).zone];
    const priced = fareBetween(caltrainFares(data), { id: from, fareZone: String(a) }, { id: to, fareZone: String(b) });
    if (!priced) throw new Error(`No fare for zone ${a} → ${b}`);
    return { amount: priced.amount, currency: priced.currency, zones: Math.abs(a - b) + 1, provenance: priced.provenance };
  }

  const lines = new Map<string, Line>();
  const stationAlong = new Map<string, number>();
  function along(shapeId: string, stationId: string): { l: Line; d: number } | undefined {
    const pts = data.shapes[shapeId];
    if (!pts || pts.length < 2) return undefined;
    let l = lines.get(shapeId);
    if (!l) { l = line(pts); lines.set(shapeId, l); }
    const key = `${shapeId}|${stationId}`;
    let d = stationAlong.get(key);
    if (d === undefined) {
      const s = need(stationId);
      d = project(l, [s.lon, s.lat]);
      stationAlong.set(key, d);
    }
    return { l, d };
  }

  function positionsAt(at: Date | string): VehiclePosition[] {
    const asOf = toLocalIso(new Date(at), data.timezone);
    const out: VehiclePosition[] = [];
    for (const day of serviceDays(at)) {
      for (const t of trainsOn(day.date)) {
        const first = toMinutes(t.stops[0]!.departs);
        const last = t.stops.at(-1)!;
        if (day.minutes < first || day.minutes > toMinutes(last.arrives ?? last.departs)) continue;
        let between: [string, string] | undefined;
        let fraction = 0;
        for (let i = 0; i < t.stops.length; i++) {
          const s = t.stops[i]!;
          const arr = toMinutes(s.arrives ?? s.departs), dep = toMinutes(s.departs);
          if (day.minutes >= arr && day.minutes <= dep) { between = [s.stationId, s.stationId]; break; }
          const next = t.stops[i + 1];
          if (!next) break;
          const nextArr = toMinutes(next.arrives ?? next.departs);
          if (day.minutes > dep && day.minutes < nextArr) {
            between = [s.stationId, next.stationId];
            fraction = (day.minutes - dep) / (nextArr - dep);
            break;
          }
        }
        if (!between) continue;
        const [a, b] = between.map(need) as [Station, Station];
        let p: Point = [lerp(a.lon, b.lon, fraction), lerp(a.lat, b.lat, fraction)];
        let heading: number | undefined = a === b ? undefined : bearing([a.lon, a.lat], [b.lon, b.lat]);
        const sa = t.shapeId ? along(t.shapeId, a.id) : undefined;
        const sb = t.shapeId ? along(t.shapeId, b.id) : undefined;
        if (sa && sb) {
          const at = pointAt(sa.l, lerp(sa.d, sb.d, fraction));
          p = at.p;
          heading = (at.heading + (sb.d < sa.d ? 180 : 0)) % 360;
        }
        out.push({
          train: t.number,
          lat: round(p[1], 6),
          lon: round(p[0], 6),
          ...(heading !== undefined ? { bearing: heading } : {}),
          between,
          fraction: round(fraction, 3),
          asOf,
          provenance: "schedule",
        });
      }
    }
    return out;
  }

  return {
    data,
    stations,
    station: (id) => stationById.get(id),
    calendarsOn,
    trainsOn,
    train,
    departures,
    stopsBetween,
    fare,
    positionsAt,
    nextTrips: (from, to, at, opts) => (need(from), need(to), nextTrips(data, from, to, at, opts)),
    lastDeparture: (from, to, at) => (need(from), need(to), lastDeparture(data, from, to, at)),
    firstDeparture: (from, to, at) => (need(from), need(to), firstDeparture(data, from, to, at)),
  };
}
