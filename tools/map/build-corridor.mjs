// The Caltrain line, its stations and the fixture day's timetable, from the published Caltrain GTFS (511, operator CT).
//
//   pnpm --filter @caltrip/map-tools corridor    → apps/web/src/map/data/corridor.json, schedule.json
//   --gtfs-ct=<zip> uses a local feed instead of downloading one (TRANSIT_511_API_KEY).
//
// corridor.json: the 30 stations with scheduled service, San Francisco → Gilroy (Stanford, event-only, is left out),
// with fare zone, Express stop, the days they are served, and their distance along the line; and the line itself:
// the longest southbound San Francisco shape stitched to the South County shape, so it runs all the way to Gilroy.
// schedule.json: every trip running on the fixture day (Thursday 2026-10-22, docs/data.md) as station stops with
// times, which the map replays to estimate where trains are. It stands in for @caltrip/data until that merges.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { distance, nearestOnLine, projector, round6, simplify } from "./lib/geo.mjs";
import { feed, openZip, seconds, servicesOn, table } from "./lib/gtfs.mjs";
import { BBOX, MAP_DATA, REPO } from "./lib/paths.mjs";

const SERVICE_DATE = "20261022";
const SERVICE = { Express: "express", Limited: "limited", "Local Weekday": "local", "Local Weekend": "weekend", "South County": "south-county" };

const zip = await openZip(await feed("CT"));
const [stops, routes, trips, stopTimes, shapeRows, zones, feedInfo] = await Promise.all(
  ["stops.txt", "routes.txt", "trips.txt", "stop_times.txt", "shapes.txt", "farezone_attributes.txt", "feed_info.txt"].map((t) => table(zip, t)),
);
const today = await servicesOn(zip, SERVICE_DATE);
const weekend = await servicesOn(zip, "20261024"); // the Saturday after, for which days a station is served
const version = feedInfo[0]?.feed_version ?? "";
const routeOf = new Map(routes.map((r) => [r.route_id, r]));
const tripOf = new Map(trips.map((t) => [t.trip_id, t]));
const parentOf = new Map(stops.map((s) => [s.stop_id, s.parent_station || s.stop_id]));
const zoneOf = new Map(stops.map((s) => [s.stop_id, s.zone_id]));
const zoneNumber = new Map(zones.map((z) => [z.zone_id, Number(/Zone (\d+)/.exec(z.zone_name)?.[1])]));

// Which routes and service days reach each station.
const reach = new Map();
for (const st of stopTimes) {
  const trip = tripOf.get(st.trip_id);
  const parent = parentOf.get(st.stop_id);
  const r = reach.get(parent) ?? { routes: new Set(), weekday: false, weekend: false, zones: new Set() };
  r.routes.add(trip.route_id);
  if (today.has(trip.service_id)) r.weekday = true;
  if (weekend.has(trip.service_id)) r.weekend = true;
  if (zoneOf.get(st.stop_id)) r.zones.add(zoneOf.get(st.stop_id));
  reach.set(parent, r);
}

// The line: southbound shapes, longest from San Francisco, stitched to the one that ends at Gilroy.
const shapes = new Map();
for (const p of shapeRows) (shapes.get(p.shape_id) ?? shapes.set(p.shape_id, []).get(p.shape_id)).push(p);
for (const pts of shapes.values()) pts.sort((a, b) => a.shape_pt_sequence - b.shape_pt_sequence);
const coordsOf = (id) => shapes.get(id).map((p) => [+p.shape_pt_lon, +p.shape_pt_lat]);
const parents = stops.filter((s) => s.location_type === "1");
const at = (id) => { const s = parents.find((p) => p.stop_id === id); return [+s.stop_lon, +s.stop_lat]; };
const southbound = [...new Set(trips.filter((t) => t.direction_id === "1").map((t) => t.shape_id))].map((id) => ({ id, coords: coordsOf(id) }));
const length = (c) => c.reduce((sum, p, i) => (i ? sum + distance(c[i - 1], p) : 0), 0);
const fromSF = southbound.filter((s) => distance(s.coords[0], at("san_francisco")) < 300).sort((a, b) => length(b.coords) - length(a.coords))[0];
const toGilroy = southbound.filter((s) => distance(s.coords.at(-1), at("gilroy")) < 300).sort((a, b) => length(b.coords) - length(a.coords))[0];
const proj = projector(37.4);
let line = fromSF.coords;
const usedShapes = [fromSF.id];
if (distance(line.at(-1), at("gilroy")) > 300) {
  const join_ = nearestOnLine(toGilroy.coords, line.at(-1), proj);
  line = [...line, ...toGilroy.coords.slice(join_.index + 1)];
  usedShapes.push(toGilroy.id);
}
line = simplify(line, 1.5, proj).map(round6);

// Stations with scheduled service, ordered along the line.
const slug = (name) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const stations = parents
  .filter((p) => reach.has(p.stop_id))
  .map((p) => {
    const r = reach.get(p.stop_id);
    const name = p.stop_name.replace(/ Caltrain Station$/, "");
    const near = nearestOnLine(line, [+p.stop_lon, +p.stop_lat], proj);
    if (near.distance > 150) throw new Error(`${name} is ${near.distance.toFixed(0)} m from the line`);
    const a = line[near.index], b = line[near.index + 1];
    const zone = Math.min(...[...r.zones].map((z) => zoneNumber.get(z)).filter(Number.isFinite));
    return {
      id: slug(name),
      gtfsId: p.stop_id,
      name,
      zone,
      lat: +p.stop_lat,
      lon: +p.stop_lon,
      at: round6([a[0] + (b[0] - a[0]) * near.t, a[1] + (b[1] - a[1]) * near.t]),
      measure: Math.round(near.measure),
      express: r.routes.has("Express"),
      days: r.weekday && r.weekend ? "daily" : r.weekday ? "weekdays" : "weekends",
    };
  })
  .sort((a, b) => a.measure - b.measure);
const index = new Map(stations.map((s, i) => [s.gtfsId, i]));
const total = Math.round(length(line));

// The fixture day's trips, as station stops in minutes after midnight: [station, departs] or [station, arrives, departs].
const byTrip = new Map();
for (const st of stopTimes) (byTrip.get(st.trip_id) ?? byTrip.set(st.trip_id, []).get(st.trip_id)).push(st);
const schedule = trips
  .filter((t) => today.has(t.service_id))
  .map((t) => {
    const calls = byTrip.get(t.trip_id).sort((a, b) => a.stop_sequence - b.stop_sequence);
    return {
      train: t.trip_short_name,
      service: SERVICE[t.route_id] ?? "local",
      direction: t.direction_id === "0" ? "nb" : "sb",
      stops: calls.map((c) => {
        const arr = seconds(c.arrival_time) / 60, dep = seconds(c.departure_time) / 60;
        const i = index.get(parentOf.get(c.stop_id));
        return arr === dep ? [i, dep] : [i, arr, dep];
      }),
    };
  })
  .sort((a, b) => a.stops[0].at(-1) - b.stops[0].at(-1) || a.train.localeCompare(b.train));

// Write, one station or trip per line so diffs stay readable.
const source = `511 SF Bay GTFS, Caltrain (operator CT), feed version ${version}`;
mkdirSync(MAP_DATA, { recursive: true });
const corridorFile = join(MAP_DATA, "corridor.json");
writeFileSync(corridorFile, `{
  "source": ${JSON.stringify(`${source}; line from shapes ${usedShapes.join(" + ")}`)},
  "bbox": ${JSON.stringify(BBOX)},
  "length": ${total},
  "stations": [
${stations.map((s) => `    ${JSON.stringify(s)}`).join(",\n")}
  ],
  "line": ${JSON.stringify(line)}
}
`);
const scheduleFile = join(MAP_DATA, "schedule.json");
writeFileSync(scheduleFile, `{
  "source": ${JSON.stringify(source)},
  "serviceDate": "${SERVICE_DATE.slice(0, 4)}-${SERVICE_DATE.slice(4, 6)}-${SERVICE_DATE.slice(6)}",
  "trips": [
${schedule.map((t) => `    ${JSON.stringify(t)}`).join(",\n")}
  ]
}
`);
await zip.close();
console.log(`${relative(REPO, corridorFile)}: ${stations.length} stations, ${(total / 1000).toFixed(1)} km of line in ${line.length} points (${usedShapes.join(" + ")})`);
console.log(`${relative(REPO, scheduleFile)}: ${schedule.length} trips on ${SERVICE_DATE}, feed version ${version}`);
