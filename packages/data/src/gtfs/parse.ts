/**
 * GTFS CSV → compact `ScheduleData` JSON. Pure: takes the feed's files as text,
 * so the script (network + unzip) and tests (fixture text) share it.
 */
import type { Direction, ScheduleCalendar, ScheduleData, ScheduleStation, ScheduleTrain, Service, TrainStop } from "../types.ts";

export type GtfsFiles = Record<string, string | undefined>;

/** RFC 4180 CSV with a header row → objects. Handles quotes, escaped quotes, CRLF and a BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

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

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** "6:05:00" or "24:38:00" → "06:05" / "24:38". */
export function gtfsTime(t: string): string {
  const [h = "0", m = "0"] = t.split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

function required(files: GtfsFiles, name: string): Record<string, string>[] {
  const text = files[name];
  if (text === undefined) throw new Error(`GTFS feed is missing ${name}`);
  return parseCsv(text);
}

function optional(files: GtfsFiles, name: string): Record<string, string>[] {
  const text = files[name];
  return text === undefined ? [] : parseCsv(text);
}

/** Ramer–Douglas–Peucker on [lon, lat] in a local equirectangular frame; `tolerance` in metres. */
export function simplify(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length < 3) return points;
  const lat0 = (points[0]![1] * Math.PI) / 180;
  const kx = 111_320 * Math.cos(lat0);
  const ky = 110_540;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = [points[a]![0] * kx, points[a]![1] * ky];
    const [bx, by] = [points[b]![0] * kx, points[b]![1] * ky];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1, worstD = 0;
    for (let i = a + 1; i < b; i++) {
      const px = points[i]![0] * kx - ax, py = points[i]![1] * ky - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst > 0 && worstD > tolerance) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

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

export interface ParseOptions {
  operator: string;
  fetchedAt?: string;
  /** Shape simplification tolerance in metres. */
  shapeTolerance?: number;
}

/** Parses a Caltrain GTFS feed into the compact schedule the app, tests and `services/live` read. */
export function parseGtfs(files: GtfsFiles, opts: ParseOptions): ScheduleData {
  const agency = required(files, "agency.txt")[0];
  const feedInfo = optional(files, "feed_info.txt")[0];
  const stops = required(files, "stops.txt");
  const routes = required(files, "routes.txt");
  const trips = required(files, "trips.txt");
  const stopTimes = required(files, "stop_times.txt");

  // Fare zones: "Zone 3-Menlo Park to Sunnyvale" → 3.
  const zoneNumber = new Map<string, number>();
  for (const z of optional(files, "farezone_attributes.txt")) {
    const m = /zone\s*(\d+)/i.exec(z.zone_name ?? "");
    if (m) zoneNumber.set(z.zone_id!, Number(m[1]));
  }

  // Parent stations and their platforms. Parent rows carry a placeholder zone; platforms carry the real one.
  const parents = stops.filter((s) => s.location_type === "1");
  const platformParent = new Map<string, string>();
  const platformsOf = new Map<string, Record<string, string>[]>();
  const elevatorsOf = new Map<string, { id: string; name: string }[]>();
  for (const s of stops) {
    if (!s.parent_station) continue;
    if (s.location_type === "0" || s.location_type === "") {
      platformParent.set(s.stop_id!, s.parent_station);
      platformsOf.set(s.parent_station, [...(platformsOf.get(s.parent_station) ?? []), s]);
    } else if (s.location_type === "2" && /^elevator/i.test(s.stop_name ?? "")) {
      const name = (s.stop_name ?? "").replace(/^elevator:\s*/i, "").replace(/\s*Caltrain Station\s*/i, " ").trim();
      elevatorsOf.set(s.parent_station, [...(elevatorsOf.get(s.parent_station) ?? []), { id: s.stop_id!, name }]);
    }
  }

  const routeService = new Map<string, Service>();
  for (const r of routes) {
    const service = ROUTE_SERVICE[r.route_id!] ?? ROUTE_SERVICE[r.route_short_name!];
    if (!service) throw new Error(`Unknown Caltrain route ${r.route_id}`);
    routeService.set(r.route_id!, service);
  }

  // Stop times grouped by trip, in sequence.
  const timesByTrip = new Map<string, Record<string, string>[]>();
  for (const st of stopTimes) {
    const list = timesByTrip.get(st.trip_id!);
    if (list) list.push(st); else timesByTrip.set(st.trip_id!, [st]);
  }

  const gtfsToSlug = new Map(parents.map((p) => [p.stop_id!, slug(stationName(p.stop_name!))]));
  const expressStations = new Set<string>();
  const trains: ScheduleTrain[] = [];
  for (const t of trips) {
    const times = (timesByTrip.get(t.trip_id!) ?? []).sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    const service = routeService.get(t.route_id!)!;
    const stopsOut: TrainStop[] = times.map((st) => {
      const parent = platformParent.get(st.stop_id!) ?? st.stop_id!;
      const stationId = gtfsToSlug.get(parent);
      if (!stationId) throw new Error(`Trip ${t.trip_id} stops at unknown stop ${st.stop_id}`);
      const departs = gtfsTime(st.departure_time || st.arrival_time!);
      const arrives = gtfsTime(st.arrival_time || st.departure_time!);
      return arrives === departs ? { stationId, departs } : { stationId, departs, arrives };
    });
    if (service === "express") stopsOut.forEach((s) => expressStations.add(s.stationId));
    const digits = /\d+/.exec(t.trip_short_name || t.trip_id!);
    trains.push({
      number: Number(digits?.[0] ?? NaN),
      service,
      direction: (t.direction_id === "1" ? "sb" : "nb") as Direction,
      stops: stopsOut,
      tripId: t.trip_id!,
      routeId: t.route_id!,
      calendarId: t.service_id!,
      ...(t.shape_id ? { shapeId: t.shape_id } : {}),
    });
  }
  trains.sort((a, b) => a.stops[0]!.departs.localeCompare(b.stops[0]!.departs) || a.number - b.number);

  const stationRows = new Map<string, ScheduleStation>();
  for (const p of parents) {
    const name = stationName(p.stop_name!);
    const id = slug(name);
    const platforms = platformsOf.get(p.stop_id!) ?? [];
    const zones = new Set(platforms.map((pl) => zoneNumber.get(pl.zone_id!)).filter((z) => z !== undefined));
    if (zones.size !== 1) throw new Error(`Station ${name} has ${zones.size} fare zones across its platforms`);
    const byDir: Partial<Record<Direction, string>> = {};
    for (const pl of platforms) {
      if (/northbound/i.test(pl.stop_name!)) byDir.nb = pl.stop_id!;
      else if (/southbound/i.test(pl.stop_name!)) byDir.sb = pl.stop_id!;
    }
    stationRows.set(id, {
      id,
      gtfsId: p.stop_id!,
      name,
      short: SHORT[name] ?? name,
      zone: [...zones][0]!,
      lat: round(Number(p.stop_lat), 6),
      lon: round(Number(p.stop_lon), 6),
      express: expressStations.has(id),
      platforms: byDir,
      ...(elevatorsOf.has(p.stop_id!) ? { elevators: elevatorsOf.get(p.stop_id!)! } : {}),
    });
  }
  const order = orderStations(
    [...stationRows.keys()],
    trains.filter((t) => t.direction === "sb").map((t) => t.stops.map((s) => s.stationId)),
    (id) => stationRows.get(id)!.lat,
  );

  // Calendars.
  const descriptions = new Map(optional(files, "calendar_attributes.txt").map((c) => [c.service_id!, c.service_description!]));
  const calendars: Record<string, ScheduleCalendar> = {};
  const cal = (id: string): ScheduleCalendar =>
    (calendars[id] ??= { days: [false, false, false, false, false, false, false], start: "", end: "", added: [], removed: [] });
  for (const c of optional(files, "calendar.txt")) {
    const entry = cal(c.service_id!);
    entry.days = (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const).map(
      (d) => c[d] === "1",
    ) as ScheduleCalendar["days"];
    entry.start = c.start_date!;
    entry.end = c.end_date!;
  }
  for (const d of optional(files, "calendar_dates.txt")) {
    const entry = cal(d.service_id!);
    (d.exception_type === "1" ? entry.added : entry.removed).push(d.date!);
  }
  for (const [id, entry] of Object.entries(calendars)) {
    entry.added.sort();
    entry.removed.sort();
    if (descriptions.has(id)) entry.description = descriptions.get(id)!;
  }

  // Shapes, simplified to a few metres and rounded to ~1 m.
  const tolerance = opts.shapeTolerance ?? 4;
  const rawShapes = new Map<string, { seq: number; pt: [number, number] }[]>();
  for (const s of optional(files, "shapes.txt")) {
    const list = rawShapes.get(s.shape_id!) ?? [];
    list.push({ seq: Number(s.shape_pt_sequence), pt: [Number(s.shape_pt_lon), Number(s.shape_pt_lat)] });
    rawShapes.set(s.shape_id!, list);
  }
  const shapes: ScheduleData["shapes"] = {};
  for (const [id, pts] of [...rawShapes].sort(([a], [b]) => a.localeCompare(b))) {
    const line = pts.sort((a, b) => a.seq - b.seq).map((p) => p.pt);
    shapes[id] = simplify(line, tolerance).map(([x, y]) => [round(x, 5), round(y, 5)]);
  }

  // Fares (GTFS fares v1): zone pairs → adult price; reduced prices by rider category.
  const fareZonesById = new Map<string, string[]>();
  for (const r of optional(files, "fare_rules.txt")) {
    const [o, d] = [zoneNumber.get(r.origin_id!), zoneNumber.get(r.destination_id!)];
    if (o === undefined || d === undefined) continue;
    fareZonesById.set(r.fare_id!, [...(fareZonesById.get(r.fare_id!) ?? []), `${o}-${d}`]);
  }
  const fares: Record<string, number> = {};
  for (const f of optional(files, "fare_attributes.txt")) {
    for (const pair of fareZonesById.get(f.fare_id!) ?? []) fares[pair] = Number(f.price);
  }
  const categoryName = new Map(optional(files, "rider_categories.txt").map((c) => [c.rider_category_id!, c.rider_category_description!]));
  const reducedFares: Record<string, Record<string, number>> = {};
  for (const r of optional(files, "fare_rider_categories.txt")) {
    const name = categoryName.get(r.rider_category_id!) ?? r.rider_category_id!;
    for (const pair of fareZonesById.get(r.fare_id!) ?? []) (reducedFares[name] ??= {})[pair] = Number(r.price);
  }

  const sortedKeys = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));

  return {
    operator: opts.operator,
    agency: agency?.agency_name ?? opts.operator,
    timezone: agency?.agency_timezone ?? "America/Los_Angeles",
    feed: {
      version: feedInfo?.feed_version ?? "",
      start: feedInfo?.feed_start_date ?? "",
      end: feedInfo?.feed_end_date ?? "",
      publisher: feedInfo?.feed_publisher_name ?? "",
      fetchedAt: opts.fetchedAt ?? "",
    },
    stations: order.map((id) => stationRows.get(id)!),
    routes: routes.map((r) => ({
      id: r.route_id!,
      service: routeService.get(r.route_id!)!,
      color: `#${(r.route_color || "000000").toLowerCase()}`,
      textColor: `#${(r.route_text_color || "ffffff").toLowerCase()}`,
    })),
    calendars: sortedKeys(calendars),
    trains,
    shapes,
    fares: sortedKeys(fares),
    reducedFares: Object.fromEntries(Object.entries(reducedFares).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sortedKeys(v)])),
  };
}
