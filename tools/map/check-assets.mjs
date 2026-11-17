// Checks the map assets committed to apps/web against docs/map.md, without the network: CI runs it in `pnpm check`.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { openArchive } from "./lib/archive.mjs";
import { gzipSync } from "node:zlib";
import { BBOX, DEV_TILES_MAX_BYTES, FONT_STACKS, MAP_DATA, PUBLIC_MAP, REPO, WEB } from "./lib/paths.mjs";

const problems = [];
const expect = (ok, message) => ok || problems.push(message);
const json = (file) => JSON.parse(readFileSync(file, "utf8"));

// Tiles: the dev fixture is z7–10, the corridor's bbox, water and roads only, ≤ 2 MB.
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
  expect(bounds.every((v, i) => Math.abs(v - BBOX[i]) < 1e-6), `dev.pmtiles bounds ${bounds.join(",")} are not the corridor ${BBOX.join(",")}`);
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

// BART and VTA light-rail stations (build-stops.mjs): ≤ 15 KB gzip, from a feed each (its version in `about`), inside the corridor.
// The file arrives when the `stops` workflow has run with the 511 key (Actions → stops → Run workflow); search works without it, on Caltrain alone.
const stopsFile = join(WEB, "public/places/stops.json");
let stopsNote = "stops.json not built yet (run the stops workflow)";
if (existsSync(stopsFile)) {
  const text = readFileSync(stopsFile);
  const gz = gzipSync(text, { level: 9 }).length;
  expect(gz <= 15 * 1024, `stops.json is ${(gz / 1024).toFixed(1)} KB gzip, over the 15 KB budget`);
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
  stopsNote = `${stops.length} BART and VTA stops ${(gz / 1024).toFixed(1)} KB gzip`;
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`map assets ok: dev tiles ${(statSync(tiles).size / 1024).toFixed(0)} KB, ${FONT_STACKS.length} glyph stacks, ${corridor.stations.length} stations, ${places.length} places ${(placesGzip / 1024).toFixed(1)} KB gzip, ${stopsNote}`);
