/**
 * Caltrain's schedule as a view of the generic core: what `readSystem` returns, in the words riders and the app use.
 * Every Caltrain convention lives here (services by route, train numbers, northbound and southbound, station names,
 * numbered fare zones, lifts) and nowhere in `core/`. Build time only, like the reader it follows.
 */
import type { SystemFeed } from "../core/types.ts";
import type { Direction, ScheduleData, ScheduleStation, ScheduleTrain, Service } from "../types.ts";
import type { ParseOptions } from "./parse.ts";
import { optional, required, slug, sortedKeys, type GtfsFiles } from "./tables.ts";

const ROUTE_SERVICE: Record<string, Service> = {
  Express: "express",
  Limited: "limited",
  "Local Weekday": "local",
  "Local Weekend": "weekend",
  "South County": "south-county",
};

/** Compact labels for chips, maps and tight tables; everything else uses its name. */
const SHORT: Record<string, string> = {
  "San Francisco": "SF",
  "22nd Street": "22nd St",
  "South San Francisco": "S. SF",
  "California Avenue": "California Ave",
  "Mountain View": "Mtn View",
  "San Jose Diridon": "SJ Diridon",
};

export function stationName(gtfsName: string): string {
  return gtfsName.replace(/\s+Caltrain Station.*$/i, "").trim();
}

/** Orders stations along the line: a topological sort of every southbound stop sequence, latitude breaking ties. */
function orderStations(ids: string[], sequences: string[][], lat: (id: string) => number): string[] {
  const after = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const seq of sequences) {
    for (let i = 1; i < seq.length; i++) {
      const [a, b] = [seq[i - 1]!, seq[i]!];
      if (!after.get(a)!.has(b)) { after.get(a)!.add(b); indegree.set(b, indegree.get(b)! + 1); }
    }
  }
  const out: string[] = [];
  const ready = ids.filter((id) => indegree.get(id) === 0);
  while (ready.length) {
    ready.sort((x, y) => lat(y) - lat(x));
    const id = ready.shift()!;
    out.push(id);
    for (const next of after.get(id)!) {
      indegree.set(next, indegree.get(next)! - 1);
      if (indegree.get(next) === 0) ready.push(next);
    }
  }
  if (out.length !== ids.length) throw new Error("Stop sequences disagree on station order");
  return out;
}

/**
 * The compact schedule the app, tests and `services/live` read. `files` is the feed `read` came from, for the tables
 * the core doesn't model. Station order comes from the trains, never from the core's line, whose shape some trains
 * run past the end of; so `read.lineNotes` doesn't matter here.
 */
export function caltrainSchedule(read: SystemFeed, files: GtfsFiles, opts: ParseOptions): ScheduleData {
  const { system } = read;
  if (read.notes.length) throw new Error(`The feed has rows that can't be used: ${read.notes.join("; ")}`);

  const serviceOf = new Map<string, Service>();
  for (const { id, name } of system.patterns) {
    const service = ROUTE_SERVICE[id] ?? ROUTE_SERVICE[name];
    if (!service) throw new Error(`Unknown Caltrain route ${id}`);
    serviceOf.set(id, service);
  }
  // The reader leaves out a route whose type the source doesn't list, and its trains, without a note. They must not go
  // missing without a word. (A train on a route the feed doesn't have is a note, thrown above.)
  for (const r of required(files, "routes.txt")) {
    if (!serviceOf.has(r.route_id!)) {
      throw new Error(`Unknown Caltrain route ${r.route_id}: its route_type is ${r.route_type || "missing"}, not one of the source's routeTypes (core/sources.ts)`);
    }
  }

  const stopRows = required(files, "stops.txt");
  const zoneNumber = readZoneNumbers(files);
  const stationStops = inFeedOrder(system.stops.filter((s) => s.parentId), stopRows, (s) => s.parentId!);
  const stationIds = new Map(stationStops.map((s) => [s.id, slug(stationName(s.name))]));
  const trains = readTrains(read, serviceOf, stationIds);

  const expressStations = new Set(trains.filter((t) => t.service === "express").flatMap((t) => t.stops.map((s) => s.stationId)));
  const elevatorsOf = readElevators(stopRows);
  const stations = new Map<string, ScheduleStation>();
  for (const stop of stationStops) {
    const id = stationIds.get(stop.id)!;
    const name = stationName(stop.name);
    const platforms = inFeedOrder(stop.platforms ?? [], stopRows, (p) => p.id);
    // Parent rows carry a placeholder zone; platforms carry the real one.
    const zones = new Set(platforms.map((p) => zoneNumber.get(p.fareZone ?? "")).filter((z) => z !== undefined));
    if (zones.size !== 1) throw new Error(`Station ${name} has ${zones.size} fare zones across its platforms`);
    const byDirection: Partial<Record<Direction, string>> = {};
    for (const p of platforms) {
      if (/northbound/i.test(p.name)) byDirection.nb = p.id;
      else if (/southbound/i.test(p.name)) byDirection.sb = p.id;
    }
    const elevators = elevatorsOf.get(stop.parentId!);
    stations.set(id, {
      id,
      gtfsId: stop.parentId!,
      name,
      short: SHORT[name] ?? name,
      zone: [...zones][0]!,
      lat: stop.lat,
      lon: stop.lon,
      express: expressStations.has(id),
      platforms: byDirection,
      ...(elevators ? { elevators } : {}),
    });
  }
  const order = orderStations(
    [...stations.keys()],
    trains.filter((t) => t.direction === "sb").map((t) => t.stops.map((s) => s.stationId)),
    (id) => stations.get(id)!.lat,
  );

  return {
    operator: opts.operator,
    // The core falls back to the registry's name; the schedule has always fallen back to the operator's code.
    agency: required(files, "agency.txt")[0]?.agency_name ?? opts.operator,
    timezone: system.timezone,
    feed: { ...read.feed, fetchedAt: opts.fetchedAt ?? "" },
    stations: order.map((id) => stations.get(id)!),
    routes: (system.lines[0]?.routes ?? []).map(({ id, color, textColor }) => ({ id, service: serviceOf.get(id)!, color, textColor })),
    calendars: read.calendars,
    trains,
    shapes: read.shapes,
    ...readFares(read, files, zoneNumber),
  };
}

/** The items in the order of their rows in stops.txt; the core sorts by id. */
function inFeedOrder<T>(items: T[], stopRows: Record<string, string>[], idOf: (item: T) => string): T[] {
  const place = new Map(stopRows.map((r, i) => [r.stop_id!, i]));
  return [...items].sort((a, b) => place.get(idOf(a))! - place.get(idOf(b))!);
}

/** Trains by first departure, then number. `stationIds` is each station's id by its stop's in the core. */
function readTrains({ system, trips }: SystemFeed, serviceOf: Map<string, Service>, stationIds: Map<string, string>): ScheduleTrain[] {
  const nameOf = new Map(system.stops.map((s) => [s.id, s.name]));
  const trains = trips.map((t): ScheduleTrain => ({
    number: Number(/\d+/.exec(t.label ?? t.id)?.[0] ?? NaN),
    service: serviceOf.get(t.pattern!)!,
    direction: t.direction === 1 ? "sb" : "nb",
    stops: t.stops.map(({ stop, ...times }) => {
      const stationId = stationIds.get(stop);
      if (!stationId) throw new Error(`Trip ${t.id} stops at unknown stop ${nameOf.get(stop)}`);
      return { stationId, ...times };
    }),
    tripId: t.id,
    routeId: t.routeId,
    calendarId: t.calendar,
    ...(t.shapeId ? { shapeId: t.shapeId } : {}),
  }));
  return trains.sort((a, b) => a.stops[0]!.departs.localeCompare(b.stops[0]!.departs) || a.number - b.number);
}

/** Each station's lifts, by its stop_id. */
function readElevators(stopRows: Record<string, string>[]): Map<string, { id: string; name: string }[]> {
  const elevatorsOf = new Map<string, { id: string; name: string }[]>();
  for (const s of stopRows) {
    if (!s.parent_station || s.location_type !== "2" || !/^elevator/i.test(s.stop_name ?? "")) continue;
    const name = (s.stop_name ?? "").replace(/^elevator:\s*/i, "").replace(/\s*Caltrain Station\s*/i, " ").trim();
    elevatorsOf.set(s.parent_station, [...(elevatorsOf.get(s.parent_station) ?? []), { id: s.stop_id!, name }]);
  }
  return elevatorsOf;
}

/** Zone numbers by the feed's zone ids: "Zone 3-Menlo Park to Sunnyvale" → 3. */
function readZoneNumbers(files: GtfsFiles): Map<string, number> {
  const zoneNumber = new Map<string, number>();
  for (const z of optional(files, "farezone_attributes.txt")) {
    const m = /zone\s*(\d+)/i.exec(z.zone_name ?? "");
    if (m) zoneNumber.set(z.zone_id!, Number(m[1]));
  }
  return zoneNumber;
}

/** Fares by pair of zone numbers: the adult price from the core's policy, reduced ones by rider category from the feed. */
function readFares({ system }: SystemFeed, files: GtfsFiles, zoneNumber: Map<string, number>): Pick<ScheduleData, "fares" | "reducedFares"> {
  const pairsOf = new Map<string, string[]>();
  for (const r of optional(files, "fare_rules.txt")) {
    const [from, to] = [zoneNumber.get(r.origin_id!), zoneNumber.get(r.destination_id!)];
    if (from === undefined || to === undefined) continue;
    pairsOf.set(r.fare_id!, [...(pairsOf.get(r.fare_id!) ?? []), `${from}-${to}`]);
  }
  // The core answers "none" when it can't read a price. Here that would take every fare off the site without a word.
  if (pairsOf.size && system.fares.kind !== "zones") throw new Error("The feed's zone fares can't be read");

  const fares: Record<string, number> = {};
  if (system.fares.kind === "zones") {
    for (const [fromId, from] of zoneNumber) {
      for (const [toId, to] of zoneNumber) {
        const price = system.fares.adult[`${fromId}-${toId}`];
        if (price === undefined) continue;
        const pair = `${from}-${to}`;
        // Two zone ids may carry one number. Should their prices differ, choosing one would be guessing a fare.
        if (fares[pair] !== undefined && fares[pair] !== price) throw new Error(`Zones ${pair} have two fares, ${fares[pair]} and ${price}`);
        fares[pair] = price;
      }
    }
  }

  const categoryName = new Map(optional(files, "rider_categories.txt").map((c) => [c.rider_category_id!, c.rider_category_description!]));
  const reducedFares: Record<string, Record<string, number>> = {};
  for (const r of optional(files, "fare_rider_categories.txt")) {
    const name = categoryName.get(r.rider_category_id!) ?? r.rider_category_id!;
    for (const pair of pairsOf.get(r.fare_id!) ?? []) (reducedFares[name] ??= {})[pair] = Number(r.price);
  }
  return {
    fares: sortedKeys(fares),
    reducedFares: Object.fromEntries(Object.entries(reducedFares).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sortedKeys(v)])),
  };
}
