// Checks the map assets committed to apps/web against docs/map.md, without the network: CI runs it in `pnpm check`.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { openArchive } from "./lib/archive.mjs";
import { distance } from "./lib/geo.mjs";
import { OPPOSITE_PLATFORM_METRES } from "./lib/network.mjs";
import { gzipSync } from "node:zlib";
import { BAY_BBOX, BBOX, DATA_GENERATED, DEV_TILES_MAX_BYTES, FONT_STACKS, HOSTED_TILES_MAX_BYTES, MAP_DATA, PUBLIC_MAP, REPO, WEB } from "./lib/paths.mjs";
import { checkLayout } from "../../packages/data/diagram/check.mjs";

const problems = [];
const expect = (ok, message) => ok || problems.push(message);
const json = (file) => JSON.parse(readFileSync(file, "utf8"));

// Tiles: the dev fixture is z7–10, covering the Bay box, water and roads only, ≤ 2 MB.
const tiles = join(PUBLIC_MAP, "dev.pmtiles");
expect(existsSync(tiles), "apps/web/public/map/dev.pmtiles is missing (pnpm --filter @caltrip/map-tools tiles:dev)");
if (existsSync(tiles)) {
  const size = statSync(tiles).size;
  expect(size <= DEV_TILES_MAX_BYTES, `dev.pmtiles is ${(size / 1024 / 1024).toFixed(2)} MB, over the 2 MB budget`);
  const { archive, close } = await openArchive(tiles);
  const h = await archive.getHeader();
  const meta = await archive.getMetadata();
  await close();
  expect(h.minZoom === 7 && h.maxZoom === 10, `dev.pmtiles covers z${h.minZoom}–${h.maxZoom}, not z7–10`);
  const bounds = [h.minLon, h.minLat, h.maxLon, h.maxLat];
  const covers = bounds[0] <= BAY_BBOX[0] + 1e-6 && bounds[1] <= BAY_BBOX[1] + 1e-6 && bounds[2] >= BAY_BBOX[2] - 1e-6 && bounds[3] >= BAY_BBOX[3] - 1e-6;
  expect(covers, `dev.pmtiles bounds ${bounds.join(",")} do not cover the Bay ${BAY_BBOX.join(",")} (pnpm --filter @caltrip/map-tools tiles:dev)`);
  const layers = (meta.vector_layers ?? []).map((l) => l.id).sort();
  expect(JSON.stringify(layers) === JSON.stringify(["roads", "water"]), `dev.pmtiles has layers ${layers.join(", ")}; the style draws only roads and water`);
}

// Glyphs: every stack the style names, with Basic Latin and General Punctuation, and the font's licence beside them.
for (const stack of FONT_STACKS) {
  for (const range of ["0-255", "8192-8447"]) expect(existsSync(join(PUBLIC_MAP, "fonts", stack, `${range}.pbf`)), `glyphs ${stack}/${range}.pbf are missing (pnpm --filter @caltrip/map-tools glyphs)`);
}
expect(existsSync(join(PUBLIC_MAP, "fonts", "OFL.txt")), "apps/web/public/map/fonts/OFL.txt is missing: Archivo's licence travels with the glyphs");

// Line and stations: the same stations as @caltrip/data, in its order, less Stanford (event days only).
const corridor = json(join(MAP_DATA, "corridor.json"));
const data = json(join(REPO, "packages/data/generated/caltrain.json"));
const expected = data.stations.map((s) => s.id).filter((id) => id !== "stanford");
const ids = corridor.stations.map((s) => s.id);
expect(JSON.stringify(ids) === JSON.stringify(expected), `corridor.json stations (${ids.length}) are not @caltrip/data's ${expected.length} in order: ${ids.join(" ")}`);
expect(corridor.stations.every((s, i, a) => !i || s.measure > a[i - 1].measure), "corridor.json stations are not in order along the line");
expect(corridor.stations.every((s) => Object.keys(s).sort().join() === "at,id,measure"), "corridor.json stations carry more than their place on the line; names, zones and days come from @caltrip/data");
expect(corridor.line.length > 100, "corridor.json has too few line points");
const connections = json(join(MAP_DATA, "connections.json"));
// Cards from a current weekday and Saturday (#128): both dates recorded, each card with its days.
expect(/^\d{8}$/.test(connections.weekday) && /^\d{8}$/.test(connections.saturday), "connections.json does not record its weekday and Saturday service dates (pnpm --filter @caltrip/map-tools connections)");
for (const [id, cards] of Object.entries(connections.stations)) {
  for (const c of cards) {
    if (!["daily", "weekdays", "weekends"].includes(c.days)) { expect(false, `connections.json: ${id} › ${c.name} has no days`); break; }
    if (c.more !== undefined && !(Number.isInteger(c.more) && c.more > 0 && c.kind === "bus" && c.href)) { expect(false, `connections.json: ${id} › ${c.name} counts more routes without a bus card's link to them`); break; }
  }
}
for (const s of corridor.stations) {
  expect(Array.isArray(connections.stations[s.id]), `connections.json has no entry for ${s.id}`);
  const file = join(PUBLIC_MAP, "connections", `${s.id}.json`);
  expect(existsSync(file), `public/map/connections/${s.id}.json is missing`);
  if (!existsSync(file)) continue;
  // The Area tier's corridors (lib/area.mjs): at most two bus corridors, dashed, each with its stop.
  const features = json(file).features;
  const buses = features.filter((f) => f.properties.kind === "bus" && f.geometry.type !== "Point");
  expect(buses.length <= 2, `${s.id}: ${buses.length} bus corridors drawn, at most 2`);
  expect(buses.every((f) => f.properties.dashed), `${s.id}: a bus corridor is not dashed`);
  expect(features.filter((f) => f.properties.kind === "bus" && f.properties.stop).length === buses.length, `${s.id}: a bus corridor has no stop marker`);
}

// Places (build-places.mjs): ≤ 150 KB gzip, every place inside the corridor, sorted, with the fields search reads.
const PLACE_KINDS = ["airport", "attraction", "city", "college", "hospital", "museum", "neighbourhood", "park", "shopping", "stadium", "station", "town", "university", "venue", "zip"];
const placesFile = join(WEB, "public/places/places.json");
let places = [];
let placesGzip = 0;
expect(existsSync(placesFile), "apps/web/public/places/places.json is missing (pnpm --filter @caltrip/map-tools places)");
if (existsSync(placesFile)) {
  const text = readFileSync(placesFile);
  placesGzip = gzipSync(text, { level: 9 }).length;
  expect(placesGzip <= 150 * 1024, `places.json is ${(placesGzip / 1024).toFixed(1)} KB gzip, over the 150 KB budget`);
  const doc = JSON.parse(text);
  places = doc.places ?? [];
  expect(places.length > 500, `places.json has only ${places.length} places`);
  expect(doc.about?.sources?.length === 2, "places.json does not name its two sources");
  const key = (p) => [p.kind, p.name];
  let sorted = true;
  for (const [i, p] of places.entries()) {
    const ok = typeof p.name === "string" && p.name && PLACE_KINDS.includes(p.kind) && Number.isFinite(p.lat) && Number.isFinite(p.lon);
    if (!ok) { expect(false, `places.json entry ${i} is malformed: ${JSON.stringify(p)}`); break; }
    const inside = p.lon >= BBOX[0] && p.lon <= BBOX[2] && p.lat >= BBOX[1] && p.lat <= BBOX[3];
    if (!inside) { expect(false, `places.json: ${p.name} is outside the corridor`); break; }
    if (p.kind === "zip" && !/^\d{5}$/.test(p.name)) { expect(false, `places.json: ZIP ${p.name} is not five digits`); break; }
    if (Object.keys(p).some((k) => !["name", "kind", "lat", "lon", "alt", "city"].includes(k))) { expect(false, `places.json: ${p.name} carries fields search doesn't read`); break; }
    const prev = places[i - 1];
    if (prev && (key(prev)[0] > key(p)[0] || (key(prev)[0] === key(p)[0] && prev.name > p.name))) sorted = false;
  }
  expect(sorted, "places.json is not sorted by kind, then name: rebuild it so diffs stay stable");

  // What the review of the first gazetteer found wrong (PR #102): arenas missing, depots and Caltrain's own stations listed as places.
  for (const arena of ["Chase Center", "SAP Center", "Oakland Arena"]) expect(places.some((p) => p.kind === "stadium" && p.name === arena), `places.json has no ${arena}: arenas at Protomaps min_zoom 15 belong in (build-places.mjs POI_KINDS)`);
  const depot = /parking|garage|yard|maintenance|employee|platform|\blot\b|\b(facility|division|terminal|gateway|railroad|company|depot)\b|metro east/i;
  const flat = (a, b) => Math.hypot((b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), b.lat - a.lat) * 111195;
  for (const p of places.filter((p) => p.kind === "station")) {
    expect(!depot.test(p.name), `places.json: "${p.name}" is kind station but reads as a depot, yard or facility`);
    expect(!/caltrain/i.test(p.name) && !data.stations.some((st) => flat(st, p) < 400), `places.json: "${p.name}" is one of Caltrain's own stations; the station results already list it`);
  }
}

// The network (build-network.mjs): every system a Caltrain rider can change to, from 511's regional feed.
const NETWORK_MAX_GZIP = 150 * 1024, TIMETABLES_MAX_GZIP = 60 * 1024, STOPS_MAX_GZIP = 15 * 1024;
const SYSTEM_ORDER = ["caltrain", "bart", "vta", "muni", "ferry", "rail"];
const networkFile = join(DATA_GENERATED, "network.json"), timetablesFile = join(DATA_GENERATED, "network-timetables.json");
const inBay = ([lon, lat]) => lon >= BAY_BBOX[0] && lon <= BAY_BBOX[2] && lat >= BAY_BBOX[1] && lat <= BAY_BBOX[3];
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
let networkNote = "";
expect(existsSync(networkFile), "packages/data/generated/network.json is missing (the network-refresh workflow builds it)");
if (existsSync(networkFile)) {
  const text = readFileSync(networkFile);
  const gz = gzipSync(text, { level: 9 }).length;
  expect(gz <= NETWORK_MAX_GZIP, `network.json is ${kb(gz)} gzip, over the 150 KB budget`);
  const n = JSON.parse(text);
  expect(n.about?.feed === "RG" && n.about?.version && /^\d{8}$/.test(n.about?.weekday) && /^\d{8}$/.test(n.about?.saturday), "network.json: about does not name the feed, its version and the service dates");
  expect(JSON.stringify(n.systems.map((s) => s.id)) === JSON.stringify(SYSTEM_ORDER), `network.json systems are ${n.systems.map((s) => s.id).join(", ")}, not ${SYSTEM_ORDER.join(", ")}`);
  for (const id of ["caltrain", "bart", "vta", "muni"]) expect(n.systems.find((s) => s.id === id)?.lines.length > 0, `network.json: ${id} has no lines; did the regional feed drop it?`);
  const stationIds = new Map(n.systems.map((s) => [s.id, new Set(s.stations.map((x) => x.id))]));
  for (const s of n.systems) {
    const ownId = (id) => (s.id === "caltrain" ? !id.includes(":") : id.startsWith(`${s.id}:`));
    for (const x of s.stations) {
      if (!ownId(x.id) || !x.name || !x.stopIds?.length && s.id !== "caltrain") { expect(false, `network.json: station ${x.id} of ${s.id} is malformed`); break; }
      if (!inBay([x.lon, x.lat])) { expect(false, `network.json: station ${x.id} is outside the Bay box`); break; }
      // Rank (lib/network.mjs › ranks): the map shows stations by it as a rider zooms in.
      if (![0, 1, 2].includes(x.rank)) { expect(false, `network.json: station ${x.id} has no rank 0, 1 or 2; rebuild it with build-network.mjs`); break; }
    }
    // BART's own real-time feed names platforms by BART's own ids ("W40-3"): every BART station carries at least one beside the regional ones (#189).
    if (s.id === "bart") {
      const without = s.stations.find((x) => !x.stopIds.some((id) => /^[A-Z]\d{2}(-\d+)?$/.test(id)));
      expect(!without, `network.json: BART station ${without?.id} has none of BART's own platform ids (like W40-3, or H40 for the airport); did build-network.mjs read BART's own GTFS?`);
    }
    // A stop's two platforms are one station (#225): no two stations of a system are closer than the build's reach.
    const close = s.stations.flatMap((a, i) => s.stations.slice(i + 1).filter((b) => distance([a.lon, a.lat], [b.lon, b.lat]) < OPPOSITE_PLATFORM_METRES).map((b) => `${a.id} and ${b.id}`))[0];
    expect(!close, `network.json: ${s.id} has two stations under ${OPPOSITE_PLATFORM_METRES} m apart (${close}), which are one stop's two platforms`);
    const ends = new Set(s.lines.flatMap((l) => [l.stops[0]?.station, l.stops.at(-1)?.station]));
    const wrongEnd = s.stations.find((x) => ends.has(x.id) && x.rank !== 0);
    expect(!wrongEnd, `network.json: ${wrongEnd?.id} ends a line but is not rank 0`);
    expect(s.stations.every((x, i, a) => !i || a[i - 1].id < x.id), `network.json: ${s.id} stations are not sorted by id`);
    expect(s.lines.every((l, i, a) => !i || a[i - 1].id < l.id), `network.json: ${s.id} lines are not sorted by id`);
    for (const l of s.lines) {
      const where = `network.json: ${l.id}`;
      expect(l.id === "caltrain" ? s.id === "caltrain" : l.id.startsWith(`${s.id}:`), `${where} is not named for its system`);
      // Empty where the route publishes no colour (the map draws it in its system's); Caltrain's is always set.
      expect(/^#[0-9a-f]{6}$/.test(l.color) || (l.color === "" && s.id !== "caltrain"), `${where} colour "${l.color}" is not #rrggbb in lower case, or empty for a route with none`);
      expect(l.routeIds.length > 0 || s.id === "caltrain", `${where} has no route ids`);
      expect(l.shape.length >= 2 && l.shape.every(inBay), `${where} has a shape point outside the Bay box, or fewer than 2`);
      expect(l.stops.length >= 2, `${where} has fewer than 2 stops`);
      expect(l.stops.every((x, i, a) => (!i || x.alongM >= a[i - 1].alongM) && x.alongM <= l.lengthM), `${where}: stops are not in order along the line, or run past its end`);
      const unknown = l.stops.find((x) => !stationIds.get(s.id).has(x.station));
      expect(!unknown, `${where} stops at ${unknown?.station}, which is not a ${s.id} station`);
    }
  }
  const ct = n.systems.find((s) => s.id === "caltrain");
  expect(JSON.stringify(ct?.lines[0]?.stops.map((x) => x.station)) === JSON.stringify(corridor.stations.map((x) => x.id)), "network.json: Caltrain's stops are not corridor.json's stations in order");
  for (const [k, v] of Object.entries(n.interchanges)) {
    expect(stationIds.get("caltrain").has(k), `network.json: interchanges names ${k}, not a Caltrain station`);
    expect(ct?.stations.find((x) => x.id === k)?.rank === 0, `network.json: ${k} is a place to change but not rank 0`);
    expect(v.length && v.every((x, i) => x !== "caltrain" && SYSTEM_ORDER.includes(x) && (!i || SYSTEM_ORDER.indexOf(v[i - 1]) < SYSTEM_ORDER.indexOf(x))), `network.json: ${k}'s interchanges ${v.join(",")} are not systems in order`);
  }
  const counts = n.systems.map((s) => `${s.id} ${s.lines.length}/${s.stations.length}`).join(", ");

  expect(existsSync(timetablesFile), "network-timetables.json is missing; build-network.mjs writes it with network.json");
  let ttNote = "";
  if (existsSync(timetablesFile)) {
    const tt = readFileSync(timetablesFile);
    const tgz = gzipSync(tt, { level: 9 }).length;
    expect(tgz <= TIMETABLES_MAX_GZIP, `network-timetables.json is ${kb(tgz)} gzip, over the 60 KB budget`);
    const t = JSON.parse(tt);
    expect(JSON.stringify(t.about) === JSON.stringify(n.about), "network-timetables.json is from another build than network.json");
    const lineIds = new Set(n.systems.flatMap((s) => s.lines.map((l) => l.id)));
    for (const trip of t.trips) {
      const ok = ["ferry", "rail"].includes(trip.system) && lineIds.has(trip.line) && trip.days.length && trip.stops.length >= 2
        && trip.stops.every(([st, time]) => stationIds.get(trip.system).has(st) && /^\d{2}:\d{2}$/.test(time));
      if (!ok) { expect(false, `network-timetables.json: trip ${trip.id} is malformed`); break; }
    }
    ttNote = `, timetables ${t.trips.length} trips ${kb(tgz)} gzip (≤ 60 KB)`;
  }
  networkNote = `network ${counts} (lines/stations) ${kb(gz)} gzip (≤ 150 KB)${ttNote}`;
}

// Diagram layout (packages/data/diagram/layout.json): hand-kept schematic layout kept in step with network.json.
const diagramFile = join(REPO, "packages/data/diagram/layout.json");
let diagramNote = "";
expect(existsSync(diagramFile), "packages/data/diagram/layout.json is missing");
if (existsSync(diagramFile) && existsSync(networkFile)) {
  const layout = json(diagramFile);
  const net = json(networkFile);
  for (const problem of checkLayout(layout, net)) problems.push(problem);
  diagramNote = `diagram layout ${Object.keys(layout.stations ?? {}).length} stations (${Object.keys(layout.omitted ?? {}).length} omitted), ${layout.joins?.length ?? 0} joins, ${layout.ties?.length ?? 0} ties, ${Object.keys(layout.lines ?? {}).length} lines`;
}

// BART and VTA stations for place search (build-network.mjs › searchStops): ≤ 15 KB gzip, the feed's version in `about`, inside the corridor.
const stopsFile = join(WEB, "public/places/stops.json");
let stopsNote = "";
expect(existsSync(stopsFile), "apps/web/public/places/stops.json is missing (the network-refresh workflow builds it)");
if (existsSync(stopsFile)) {
  const text = readFileSync(stopsFile);
  const gz = gzipSync(text, { level: 9 }).length;
  expect(gz <= STOPS_MAX_GZIP, `stops.json is ${kb(gz)} gzip, over the 15 KB budget`);
  const doc = JSON.parse(text);
  const stops = doc.stops ?? [];
  const sources = doc.about?.sources ?? [];
  expect(JSON.stringify(sources.map((x) => x.agency)) === JSON.stringify(["bart", "vta"]), "stops.json does not name its two sources, BART then VTA");
  expect(sources.every((x) => x.version && x.operator), "stops.json: a source has no feed version or operator");
  const ids = new Set();
  let sortedStops = true;
  for (const [i, p] of stops.entries()) {
    const ok = typeof p.id === "string" && p.id.startsWith(`${p.agency}:`) && typeof p.name === "string" && p.name && ["bart", "vta"].includes(p.agency) && Number.isFinite(p.lat) && Number.isFinite(p.lon);
    if (!ok) { expect(false, `stops.json entry ${i} is malformed: ${JSON.stringify(p)}`); break; }
    if (Object.keys(p).sort().join() !== "agency,id,lat,lon,name") { expect(false, `stops.json: ${p.name} carries fields search doesn't read`); break; }
    if (!(p.lon >= BBOX[0] && p.lon <= BBOX[2] && p.lat >= BBOX[1] && p.lat <= BBOX[3])) { expect(false, `stops.json: ${p.name} is outside the corridor`); break; }
    if (ids.has(p.id)) { expect(false, `stops.json: ${p.id} is listed twice`); break; }
    ids.add(p.id);
    const prev = stops[i - 1];
    if (prev && (prev.agency > p.agency || (prev.agency === p.agency && (prev.name > p.name || (prev.name === p.name && prev.id > p.id))))) sortedStops = false;
  }
  expect(sortedStops, "stops.json is not sorted by agency, name, id: rebuild it so diffs stay stable");
  for (const x of sources) expect(stops.filter((p) => p.agency === x.agency).length === x.stations && x.stations > 0, `stops.json: ${x.name} lists ${stops.filter((p) => p.agency === x.agency).length} stops but its source says ${x.stations}`);
  stopsNote = `${stops.length} BART and VTA stops ${kb(gz)} gzip (≤ 15 KB)`;
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`map assets ok:
  dev tiles ${(statSync(tiles).size / 1024).toFixed(0)} KB (≤ ${DEV_TILES_MAX_BYTES / 1024 / 1024} MB); hosted tiles ≤ ${HOSTED_TILES_MAX_BYTES / 1024 / 1024} MB, held by build-tiles.mjs in the tiles workflow
  ${networkNote}
  ${diagramNote}
  connections for ${connections.weekday} (weekday) and ${connections.saturday} (Saturday)
  ${stopsNote}
  ${FONT_STACKS.length} glyph stacks, ${corridor.stations.length} stations, ${places.length} places ${(placesGzip / 1024).toFixed(1)} KB gzip (≤ 150 KB)`);
