// The Caltrain line as the map draws it, and where each station sits on it, from the published Caltrain GTFS (511,
// operator CT).
//
//   pnpm --filter @caltrip/map-tools corridor    → apps/web/src/map/data/corridor.json
//   --gtfs-ct=<zip> uses a local feed instead of downloading one (TRANSIT_511_API_KEY).
//
// corridor.json: the line (the longest southbound San Francisco shape stitched to the South County shape, so it runs
// all the way to Gilroy) and, for the 30 stations with scheduled service (Stanford, event-only, is left out), the
// point on the line and the distance along it. Everything else about stations, and every train, comes from
// @caltrip/data (packages/data/generated/caltrain.json); check-assets.mjs holds the two to the same stations.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { distance, nearestOnLine, projector, round6, simplify } from "./lib/geo.mjs";
import { feed, openZip, servicesOn, table } from "./lib/gtfs.mjs";
import { BBOX, MAP_DATA, REPO } from "./lib/paths.mjs";

const SERVICE_DATE = "20261022";

const zip = await openZip(await feed("CT"));
const [stops, trips, stopTimes, shapeRows, feedInfo] = await Promise.all(["stops.txt", "trips.txt", "stop_times.txt", "shapes.txt", "feed_info.txt"].map((t) => table(zip, t)));
const version = feedInfo[0]?.feed_version ?? "";
const today = await servicesOn(zip, SERVICE_DATE);
const weekend = await servicesOn(zip, "20261024"); // the Saturday after
const tripOf = new Map(trips.map((t) => [t.trip_id, t]));
const parentOf = new Map(stops.map((s) => [s.stop_id, s.parent_station || s.stop_id]));

// Stations with scheduled service on the fixture Thursday or the Saturday after (Stanford, event days only, has none).
const reach = new Set();
for (const st of stopTimes) {
  const trip = tripOf.get(st.trip_id);
  if (today.has(trip.service_id) || weekend.has(trip.service_id)) reach.add(parentOf.get(st.stop_id));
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
    const name = p.stop_name.replace(/ Caltrain Station$/, "");
    const near = nearestOnLine(line, [+p.stop_lon, +p.stop_lat], proj);
    if (near.distance > 150) throw new Error(`${name} is ${near.distance.toFixed(0)} m from the line`);
    const a = line[near.index], b = line[near.index + 1];
    return { id: slug(name), at: round6([a[0] + (b[0] - a[0]) * near.t, a[1] + (b[1] - a[1]) * near.t]), measure: Math.round(near.measure) };
  })
  .sort((a, b) => a.measure - b.measure);
const total = Math.round(length(line));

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
await zip.close();
console.log(`${relative(REPO, corridorFile)}: ${stations.length} stations, ${(total / 1000).toFixed(1)} km of line in ${line.length} points (${usedShapes.join(" + ")})`);
