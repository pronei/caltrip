// Checks the map assets committed to apps/web against docs/map.md, without the network: CI runs it in `pnpm check`.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { openArchive } from "./lib/archive.mjs";
import { BBOX, DEV_TILES_MAX_BYTES, FONT_STACKS, MAP_DATA, PUBLIC_MAP, REPO } from "./lib/paths.mjs";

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

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`map assets ok: dev tiles ${(statSync(tiles).size / 1024).toFixed(0)} KB, ${FONT_STACKS.length} glyph stacks, ${corridor.stations.length} stations`);
