/**
 * Reads any one agency's GTFS feed into the generic model. Pure: the feed's files as text in, a `SystemFeed` out.
 * Nothing here may name an agency or know its conventions; those belong in a view of what this returns. Build time
 * only: it must not be imported from `src/index.ts`, `network/index.ts` or anything under `apps/web/src`.
 *
 * Choices between equals go by id in code-unit order, not by which row came first. The order of some files' rows does
 * count: lines, patterns and `routeIds` are in the order of routes.txt, by design, and where two fares price the same
 * zones the later in fare_attributes.txt wins. Trips and notes follow trips.txt.
 */
import { gtfsTime, optional, required, round, simplify, slug, sortedKeys, type GtfsFiles } from "../gtfs/tables.ts";
import type { ScheduleCalendar } from "../types.ts";
import { alongM, apartFrom, lengthM } from "./geo.ts";
import { readFarePolicy } from "./read-fares.ts";
import type { SystemEntry } from "./registry.ts";
import type { SystemSource } from "./sources.ts";
import type { BackTrack, Line, LngLat, Stop, SystemFeed, Trip } from "./types.ts";

export interface ReadOptions {
  /** Simplification tolerance of `shapes`, in metres. Default 4. */
  shapeTolerance?: number;
  /**
   * Also keep stops no kept trip calls at: those no trip in the feed calls at, such as a station open only on some
   * days, with no scheduled trips, and those called at only by this system's own trips that were dropped. They are in
   * the system's stops and on no line. Still left out: a stop any other trip in the feed calls at, and a platform whose
   * station isn't in the feed.
   */
  keepUnserved?: boolean;
}

type Row = Record<string, string>;
type ReadSource = Pick<SystemSource, "routeTypes" | "shortNames" | "skip" | "groupBy" | "name" | "byName" | "bothWays" | "headsigns">;

/** Simplification tolerance of a line's own shape. */
const SIMPLIFY_METRES = 15;

/** Two directions' tracks further apart than this are on different streets, not side by side. */
const APART_METRES = 25;

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function readSystem(files: GtfsFiles, entry: SystemEntry, source: ReadSource, opts: ReadOptions = {}): SystemFeed {
  const agency = required(files, "agency.txt")[0];
  const info = optional(files, "feed_info.txt")[0];
  const stopRows = required(files, "stops.txt");
  const routeRows = required(files, "routes.txt");
  const routes = routeRows.filter((r) => picked(r, source));
  const tripRows = required(files, "trips.txt");
  const stopTimes = required(files, "stop_times.txt");
  const notes: string[] = [];
  const lineNotes: string[] = [];

  const routeName = (r: Row): string =>
    (source.name === "long" ? r.route_long_name || r.route_short_name : r.route_short_name || r.route_long_name) || r.route_id!;
  const lineIds = uniqueIds(entry.id, routes.map((r) => ({ key: r.route_id!, name: routeName(r) })));
  const lineOf = (routeId: string): string => (source.groupBy === "system" ? entry.id : lineIds.get(routeId)!);

  const routeIds = new Set(routes.map((r) => r.route_id!));
  const stopAt = groupStops(stopRows);
  if (source.byName) joinByName(stopAt, servedBy(routeIds, tripRows, stopTimes), source.byName);
  const read = readTrips(tripRows, stopTimes, lineOf, routeIds, new Set(routeRows.map((r) => r.route_id!)), stopAt, notes);
  const keep = new Set(read.flatMap((t) => t.calls.map((c) => c.at)));
  if (opts.keepUnserved) {
    const others = new Set(tripRows.filter((t) => !routeIds.has(t.route_id!)).map((t) => t.trip_id!));
    const elsewhere = new Set(stopTimes.filter((st) => others.has(st.trip_id!)).map((st) => stopAt.get(st.stop_id!)));
    for (const stop of stopAt.values()) if (!elsewhere.has(stop) && !stop.lostParent) keep.add(stop);
  }
  // Where the feed lets nobody board or leave at any call: a stop for staff, or a train that only waits there.
  const open = new Set(read.flatMap((t) => t.calls.filter((c) => !c.shut).map((c) => c.at)));
  const shut = new Set(read.flatMap((t) => t.calls.map((c) => c.at)).filter((at) => !open.has(at)));
  const { stops, idOf } = readStops([...keep], shut, entry.id, notes);
  const trips = read.map(({ trip, calls }): Trip => ({ ...trip, stops: calls.map(({ at, shut: _, ...times }) => ({ stop: idOf.get(at.key)!, ...times })) }));

  const tripsOf = new Map<string, Trip[]>();
  for (const t of trips) push(tripsOf, t.line, t);

  // Grouping by colour is the regional reader's; here, as with no grouping, each route is a line. A route no kept trip
  // runs on makes none: it would have no stops and no shape. Its pattern stays, and so does its place in the one line
  // of a system read as a whole, which lists every kept route.
  const groups = source.groupBy !== "system" ? routes.filter((r) => tripsOf.has(lineOf(r.route_id!))).map((r) => ({ id: lineOf(r.route_id!), name: routeName(r), color: r.route_color ? hex(r.route_color) : "", routes: [r] }))
    : routes.length ? [{ id: entry.id, name: entry.name, color: "", routes }] : [];
  const headsigns = new Map(tripRows.map((t) => [t.trip_id!, source.headsigns === false ? "" : t.trip_headsign ?? ""]));
  const rawShapes = readRawShapes(files);
  const byId = new Map(stops.map((s) => [s.id, s]));
  const backs = source.bothWays ? groups.map((g) => [g.id, readBack(tripsOf.get(g.id) ?? [], byId, rawShapes)] as const) : [];

  return {
    system: {
      id: entry.id,
      name: entry.name,
      mode: entry.mode,
      timezone: agency?.agency_timezone ?? "America/Los_Angeles",
      lines: groups.map((g) => readLine(g, tripsOf.get(g.id) ?? [], byId, headsigns, rawShapes, lineNotes)),
      stops,
      patterns: routes.map((r) => ({ id: r.route_id!, name: routeName(r) })),
      fares: readFarePolicy(files),
    },
    ...(source.bothWays ? { back: Object.fromEntries(backs.flatMap(([id, back]) => (back ? [[id, back]] : []))) } : {}),
    trips,
    calendars: readCalendars(files),
    shapes: Object.fromEntries([...rawShapes].map(([id, points]) => [id, drawn(points, opts.shapeTolerance ?? 4)])),
    agency: agency?.agency_name ?? entry.name,
    feed: {
      version: info?.feed_version ?? "",
      start: info?.feed_start_date ?? "",
      end: info?.feed_end_date ?? "",
      publisher: info?.feed_publisher_name ?? "",
    },
    notes,
    lineNotes,
  };
}

/** Whether a route of the feed is one of this system's. */
function picked(r: Row, source: ReadSource): boolean {
  return (!source.routeTypes || source.routeTypes.includes(r.route_type!))
    && (!source.shortNames || source.shortNames.includes(r.route_short_name!))
    && !source.skip?.test(r.route_short_name || r.route_long_name || "");
}

/**
 * An id for each item: the system's id and the name's slug. Items that share a slug each get their own key's slug
 * after it, and an item whose name has no slug (no a-z or 0-9 in it) goes by its key's. Should that still be another's
 * id, a number follows; names that are unique choose first, then items go in key order.
 */
function uniqueIds(system: string, items: { key: string; name: string }[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const { name } of items) count.set(slug(name), (count.get(slug(name)) ?? 0) + 1);
  const shares = (name: string): boolean => !slug(name) || count.get(slug(name))! > 1;
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  for (const { key, name } of [...items].sort((a, b) => Number(shares(a.name)) - Number(shares(b.name)) || byCode(a.key, b.key))) {
    const wanted = `${system}:${(shares(name) ? [slug(name), slug(key)] : [slug(name)]).filter(Boolean).join("-")}`;
    let id = wanted;
    for (let n = 2; taken.has(id); n++) id = `${wanted}-${n}`;
    taken.add(id);
    ids.set(key, id);
  }
  return ids;
}

/** A row of stops.txt that is a stop, by its stop_id, and its platforms. */
interface StopGroup {
  key: string;
  row: Row;
  platforms: Row[];
  /** The station the row names, when the feed has no such station. */
  lostParent?: string;
  /** Whether it was made from stops that share a name: its platforms then say where they are, since no row of the feed does for the whole. */
  joined?: true;
}

/** Every stop_id a trip may call at, to the stop it is part of. Entrances, lifts and the like are part of none. */
function groupStops(rows: Row[]): Map<string, StopGroup> {
  const groups = new Map<string, StopGroup>();
  for (const row of rows) if (row.location_type === "1") groups.set(row.stop_id!, { key: row.stop_id!, row, platforms: [] });
  const stations = new Map(groups);
  for (const row of rows) {
    if (row.location_type && row.location_type !== "0") continue;
    const station = row.parent_station ? stations.get(row.parent_station) : undefined;
    station?.platforms.push(row);
    // A platform whose station isn't in the feed is still somewhere a train stops, so it is a stop by itself.
    groups.set(row.stop_id!, station ?? { key: row.stop_id!, row, platforms: [], ...(row.parent_station ? { lostParent: row.parent_station } : {}) });
  }
  return groups;
}

/** The stop_ids the trips of these routes call at. */
function servedBy(routeIds: Set<string>, tripRows: Row[], stopTimes: Row[]): Set<string> {
  const trips = new Set(tripRows.filter((t) => routeIds.has(t.route_id!)).map((t) => t.trip_id!));
  return new Set(stopTimes.filter((st) => trips.has(st.trip_id!)).map((st) => st.stop_id!));
}

/**
 * Makes stations of the served stops that have none in the feed: stops with one name, once `ending` is off it, that are
 * all within `withinM` metres of each other. A stop with no other to join is a station of one platform. The station is
 * in the middle of its platforms.
 */
function joinByName(stopAt: Map<string, StopGroup>, served: Set<string>, { ending, withinM }: NonNullable<SystemSource["byName"]>): void {
  const at = (row: Row): LngLat => [Number(row.stop_lon), Number(row.stop_lat)];
  const middle = (rows: Row[], of: "stop_lon" | "stop_lat"): string => String(rows.reduce((sum, r) => sum + Number(r[of]), 0) / rows.length);
  const named = new Map<string, Row[][]>();
  for (const id of [...served].sort(byCode)) {
    const stop = stopAt.get(id);
    if (!stop || stop.row.location_type === "1" || stop.lostParent) continue;
    const name = stop.row.stop_name!.replace(ending, "");
    const near = named.get(name)?.find((rows) => rows.every((r) => lengthM([at(r), at(stop.row)]) <= withinM));
    if (near) near.push(stop.row); else push(named, name, [stop.row]);
  }
  for (const [name, stations] of named) {
    for (const platforms of stations) {
      const row: Row = { ...platforms[0]!, stop_name: name, stop_lon: middle(platforms, "stop_lon"), stop_lat: middle(platforms, "stop_lat") };
      const station: StopGroup = { key: row.stop_id!, row, platforms, joined: true };
      for (const p of platforms) stopAt.set(p.stop_id!, station);
    }
  }
}

interface ReadTrip {
  trip: Omit<Trip, "stops">;
  /** `shut`: nobody may board or leave at this call. */
  calls: { at: StopGroup; departs: string; arrives?: string; shut?: true }[];
}

/** The kept routes' trips in the feed's order, their calls in sequence. Notes each call and trip it drops. */
function readTrips(rows: Row[], stopTimes: Row[], lineOf: (routeId: string) => string, routeIds: Set<string>, feedRouteIds: Set<string>, stopAt: Map<string, StopGroup>, notes: string[]): ReadTrip[] {
  const kept = rows.filter((t) => routeIds.has(t.route_id!));
  const timesOf = new Map<string, Row[]>(kept.map((t) => [t.trip_id!, []]));
  for (const st of stopTimes) timesOf.get(st.trip_id!)?.push(st);

  const out: ReadTrip[] = [];
  for (const t of rows) {
    const id = t.trip_id!;
    if (!routeIds.has(t.route_id!)) {
      // A route the source doesn't pick is another system's, and leaving it out loses nothing. One the feed doesn't have is a loss.
      if (!feedRouteIds.has(t.route_id!)) notes.push(`trip ${id}: unknown route ${t.route_id}`);
      continue;
    }
    const calls: ReadTrip["calls"] = [];
    for (const st of timesOf.get(id)!.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence))) {
      const at = stopAt.get(st.stop_id!);
      if (!at) { notes.push(`trip ${id}: unknown stop ${st.stop_id}`); continue; }
      // GTFS lets a call between timed ones go without a time. Filling it in would be inventing one.
      if (!st.departure_time && !st.arrival_time) { notes.push(`trip ${id}: no time at stop ${st.stop_id}`); continue; }
      const departs = gtfsTime(st.departure_time || st.arrival_time!);
      const arrives = gtfsTime(st.arrival_time || st.departure_time!);
      calls.push({ at, departs, ...(arrives === departs ? {} : { arrives }), ...(st.pickup_type === "1" && st.drop_off_type === "1" ? { shut: true } : {}) });
    }
    if (calls.length < 2) { notes.push(`trip ${id}: fewer than two stops`); continue; }
    out.push({
      trip: {
        id,
        line: lineOf(t.route_id!),
        direction: t.direction_id === "1" ? 1 : 0,
        ...(t.trip_short_name ? { label: t.trip_short_name } : {}),
        pattern: t.route_id!,
        routeId: t.route_id!,
        ...(t.shape_id ? { shapeId: t.shape_id } : {}),
        calendar: t.service_id!,
      },
      calls,
    });
  }
  return out;
}

/** The kept stops, sorted by id, and each one's id by its stop_id. */
function readStops(kept: StopGroup[], shut: Set<StopGroup>, system: string, notes: string[]): { stops: Stop[]; idOf: Map<string, string> } {
  const groups = kept.sort((a, b) => byCode(a.key, b.key));
  const idOf = uniqueIds(system, groups.map(({ key, row }) => ({ key, name: row.stop_name ?? "" })));
  const stops = groups.map((group): Stop => {
    const { key, row, platforms, lostParent, joined } = group;
    if (lostParent) notes.push(`stop ${key}: unknown parent station ${lostParent}`);
    const zones = new Set(platforms.map((p) => p.zone_id).filter(Boolean));
    // Platforms in different zones leave the station with none: picking one would be guessing a fare.
    const fareZone = zones.size ? (zones.size === 1 ? [...zones][0] : undefined) : row.zone_id;
    return {
      id: idOf.get(key)!,
      name: row.stop_name ?? "",
      lon: round(Number(row.stop_lon), 6),
      lat: round(Number(row.stop_lat), 6),
      ...(fareZone ? { fareZone } : {}),
      stopIds: [...new Set([key, ...platforms.map((p) => p.stop_id!)])].sort(byCode),
      ...(row.location_type === "1" ? { parentId: key } : {}),
      ...(platforms.length ? {
        platforms: [...platforms].sort((a, b) => byCode(a.stop_id!, b.stop_id!))
          .map((p) => ({
            id: p.stop_id!,
            name: p.stop_name ?? "",
            ...(joined ? { lon: round(Number(p.stop_lon), 6), lat: round(Number(p.stop_lat), 6) } : {}),
            ...(p.zone_id ? { fareZone: p.zone_id } : {}),
          })),
      } : {}),
      ...(shut.has(group) ? { noBoarding: true } : {}),
    };
  });
  return { stops: stops.sort((a, b) => byCode(a.id, b.id)), idOf };
}

/** One line: its colours, what its directions are called, its shape, and its stops in the order it passes them. */
function readLine(
  { id, name, color, routes }: { id: string; name: string; color: string; routes: Row[] },
  trips: Trip[],
  stopById: Map<string, Stop>,
  headsigns: Map<string, string>,
  rawShapes: Map<string, LngLat[]>,
  lineNotes: string[],
): Line {
  const ways = [trips.filter((t) => t.direction === 0), trips.filter((t) => t.direction === 1)] as const;

  // The line is drawn, and its stops ordered, the way direction 0 runs, or direction 1 when it has no direction-0
  // trips at all. Shapes are looked for that way only: one of the other way's would turn the stops around.
  const forward = ways[0].length ? 0 : 1;
  const { shape } = trackOf(ways[forward], stopById, rawShapes);
  const stops = stopsAlong(shape, trips, stopById);
  const place = new Map(stops.map((s, i) => [s.stop, i]));
  for (const t of trips) {
    const sign = t.direction === forward ? 1 : -1;
    // By place in the list, not by distance: stops past the shape's end all land on its end, where only their ids
    // order them, and a trip that passes them differently has to show up here.
    if (t.stops.some((s, i) => i > 0 && (place.get(s.stop)! - place.get(t.stops[i - 1]!.stop)!) * sign < 0)) {
      lineNotes.push(`line ${id}: trip ${t.id} runs against the line's stop order`);
    }
  }

  const direction = (way: Trip[]): string => {
    const last = longestTrip(way)?.stops.at(-1);
    return mostCommon(way.map((t) => headsigns.get(t.id)!).filter(Boolean)) ?? (last ? stopById.get(last.stop)!.name : "");
  };
  return {
    id,
    name,
    color,
    routes: routes.map((r) => ({ id: r.route_id!, color: hex(r.route_color || "000000"), textColor: hex(r.route_text_color || "ffffff") })),
    directions: [direction(ways[0]), direction(ways[1])],
    routeIds: routes.map((r) => r.route_id!),
    shape,
    lengthM: lengthM(shape),
    stops,
  };
}

/** The track direction 1 runs on, and where it leaves direction 0's; undefined unless trips run both ways. */
function readBack(trips: Trip[], stopById: Map<string, Stop>, rawShapes: Map<string, LngLat[]>): BackTrack | undefined {
  const [there, back] = [trips.filter((t) => t.direction === 0), trips.filter((t) => t.direction === 1)];
  if (!there.length || !back.length) return undefined;
  const line = trackOf(there, stopById, rawShapes);
  const { points, shape } = trackOf(back, stopById, rawShapes);
  return {
    shape,
    lengthM: lengthM(shape),
    stops: stopsAlong(shape, back, stopById),
    apart: apartFrom(points, line.points, APART_METRES, line.shape).map((piece) => drawn(piece, SIMPLIFY_METRES)),
  };
}

/** Where the trips run, as the feed gives it and as a line draws it: their longest shape, or their longest trip stop to stop when they have none. */
function trackOf(trips: Trip[], stopById: Map<string, Stop>, rawShapes: Map<string, LngLat[]>): { points: LngLat[]; shape: LngLat[] } {
  const points = longestShape(trips, rawShapes);
  if (points) return { points, shape: drawn(points, SIMPLIFY_METRES) };
  // Stop to stop, every stop is kept: nothing is simplified away.
  const stops = longestTrip(trips)?.stops.map((s) => placeOf(s.stop, stopById)) ?? [];
  return { points: stops, shape: drawn(stops, 0) };
}

/** Every stop the trips call at, in the order the shape passes them. */
function stopsAlong(shape: LngLat[], trips: Trip[], stopById: Map<string, Stop>): { stop: string; alongM: number }[] {
  return [...new Set(trips.flatMap((t) => t.stops.map((s) => s.stop)))]
    .map((stop) => ({ stop, alongM: alongM(shape, placeOf(stop, stopById)) }))
    .sort((a, b) => a.alongM - b.alongM || byCode(a.stop, b.stop));
}

const placeOf = (stop: string, stopById: Map<string, Stop>): LngLat => [stopById.get(stop)!.lon, stopById.get(stop)!.lat];

/** The trip with the most stops; of several, the first by id. */
function longestTrip(trips: Trip[]): Trip | undefined {
  return trips.reduce<Trip | undefined>((best, t) =>
    !best || t.stops.length > best.stops.length || (t.stops.length === best.stops.length && t.id < best.id) ? t : best, undefined);
}

/** The longest in metres of the trips' shapes; of several, the first by id. One with no length is no shape. */
function longestShape(trips: Trip[], rawShapes: Map<string, LngLat[]>): LngLat[] | undefined {
  let best: LngLat[] | undefined, length = 0;
  for (const id of [...new Set(trips.flatMap((t) => t.shapeId ?? []))].sort(byCode)) {
    const points = rawShapes.get(id) ?? [];
    if (lengthM(points) > length) { best = points; length = lengthM(points); }
  }
  return best;
}

/** The value there are most of; of several, the first in code-unit order. */
function mostCommon(values: string[]): string | undefined {
  const count = new Map<string, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort(([a, n], [b, m]) => m - n || byCode(a, b))[0]?.[0];
}

/** A feed's colour, which it writes without the "#". */
const hex = (color: string): string => `#${color.toLowerCase()}`;

/** Points simplified to `tolerance` metres (0 keeps them all) and rounded to about a metre. */
function drawn(points: LngLat[], tolerance: number): LngLat[] {
  return (tolerance ? simplify(points, tolerance) : points).map(([x, y]) => [round(x, 5), round(y, 5)]);
}

/** Every shape's points in sequence, by shape_id. */
function readRawShapes(files: GtfsFiles): Map<string, LngLat[]> {
  const shapes = new Map<string, { seq: number; point: LngLat }[]>();
  for (const s of optional(files, "shapes.txt")) {
    push(shapes, s.shape_id!, { seq: Number(s.shape_pt_sequence), point: [Number(s.shape_pt_lon), Number(s.shape_pt_lat)] });
  }
  return new Map([...shapes].sort(([a], [b]) => a.localeCompare(b)).map(([id, points]) => [id, points.sort((a, b) => a.seq - b.seq).map((p) => p.point)]));
}

/** Every service's days and its dates added and removed. */
function readCalendars(files: GtfsFiles): Record<string, ScheduleCalendar> {
  const descriptions = new Map(optional(files, "calendar_attributes.txt").map((c) => [c.service_id!, c.service_description!]));
  const calendars: Record<string, ScheduleCalendar> = {};
  const calendar = (id: string): ScheduleCalendar =>
    (calendars[id] ??= { days: [false, false, false, false, false, false, false], start: "", end: "", added: [], removed: [] });
  for (const c of optional(files, "calendar.txt")) {
    const service = calendar(c.service_id!);
    service.days = (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const).map((d) => c[d] === "1") as ScheduleCalendar["days"];
    service.start = c.start_date!;
    service.end = c.end_date!;
  }
  for (const d of optional(files, "calendar_dates.txt")) {
    const service = calendar(d.service_id!);
    (d.exception_type === "1" ? service.added : service.removed).push(d.date!);
  }
  for (const [id, service] of Object.entries(calendars)) {
    service.added.sort();
    service.removed.sort();
    if (descriptions.has(id)) service.description = descriptions.get(id)!;
  }
  return sortedKeys(calendars);
}

function push<T>(lists: Map<string, T[]>, key: string, item: T): void {
  const list = lists.get(key);
  if (list) list.push(item); else lists.set(key, [item]);
}
