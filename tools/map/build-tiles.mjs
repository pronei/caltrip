// Builds the Bay basemap (lib/paths.mjs › BAY_BBOX) as a PMTiles archive cut from the Protomaps daily build.
//
//   pnpm --filter @caltrip/map-tools tiles       z7–14 → tools/map/dist/caltrain-corridor.pmtiles (upload to R2, set PMTILES_URL;
//                                                the object keeps its corridor name so production's PMTILES_URL holds)
//   pnpm --filter @caltrip/map-tools tiles:dev   z7–10 → apps/web/public/map/dev.pmtiles (committed)
//   --build=YYYYMMDD picks a daily build; the default is the newest one listed on build-metadata.protomaps.dev.
//
// 1. `pmtiles extract` reads only the Bay's tiles from the remote build (HTTP range requests).
// 2. Each tile is cut to what the style draws: water, highways and major roads. No POIs, buildings, landuse,
//    places or boundaries, and only the properties the style filters on (names in 40 languages go too).
// 3. The cut tiles go into a temporary MBTiles, and `pmtiles convert` writes the final deduplicated archive.
// Budgets from docs/map.md: dev fixture ≤ 2 MB, hosted tiles ≤ 40 MB. Going over fails the script.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { dirname, join, relative } from "node:path";
import { openArchive, tilesCovering } from "./lib/archive.mjs";
import { cutTile } from "./lib/mvt.mjs";
import { BAY_BBOX as BBOX, CACHE, DEV_TILES_MAX_BYTES, HOSTED_TILES_MAX_BYTES, PUBLIC_MAP, REPO, TOOLS } from "./lib/paths.mjs";
import { pmtilesCli } from "./lib/pmtiles-cli.mjs";

const dev = process.argv.includes("--dev");
const MIN_ZOOM = 7;
const MAX_ZOOM = dev ? 10 : 14;
const OUT = dev ? join(PUBLIC_MAP, "dev.pmtiles") : join(TOOLS, "dist/caltrain-corridor.pmtiles");
const BUDGET = dev ? DEV_TILES_MAX_BYTES : HOSTED_TILES_MAX_BYTES;

// What survives, per Protomaps basemap layer. Land is the style's background (canvas), so `earth` is not needed.
const KEEP_PROPS = ["kind", "kind_detail", "min_zoom"];
const RULES = {
  water: { props: KEEP_PROPS },
  roads: {
    keep: (p) => (p.kind === "highway" || p.kind === "major_road") && !String(p.kind_detail ?? "").endsWith("_link"),
    props: KEEP_PROPS,
  },
};

async function newestBuild() {
  const res = await fetch("https://build-metadata.protomaps.dev/builds.json");
  if (!res.ok) throw new Error(`build-metadata.protomaps.dev: HTTP ${res.status}`);
  const builds = await res.json();
  return builds.map((b) => b.key.replace(".pmtiles", "")).sort().at(-1);
}

const build = process.argv.find((a) => a.startsWith("--build="))?.slice(8) ?? (await newestBuild());
if (!/^\d{8}$/.test(build)) throw new Error(`--build must be YYYYMMDD, got ${build}`);
const pmtiles = await pmtilesCli();
mkdirSync(CACHE, { recursive: true });

// 1. Extract the Bay from the remote build.
const raw = join(CACHE, `protomaps-${build}-bay-z${MIN_ZOOM}-${MAX_ZOOM}.pmtiles`);
if (!existsSync(raw)) {
  console.log(`Extracting z${MIN_ZOOM}–${MAX_ZOOM} for ${BBOX.join(",")} from the ${build} Protomaps build`);
  execFileSync(pmtiles, ["extract", `https://build.protomaps.com/${build}.pmtiles`, raw, `--bbox=${BBOX.join(",")}`, `--minzoom=${MIN_ZOOM}`, `--maxzoom=${MAX_ZOOM}`, "--quiet"], { stdio: "inherit" });
}

// 2. Cut every tile.
const { archive, close } = await openArchive(raw);
const header = await archive.getHeader();
const metadata = await archive.getMetadata();
const mbtiles = join(CACHE, `cut-${build}-z${MIN_ZOOM}-${MAX_ZOOM}.mbtiles`);
rmSync(mbtiles, { force: true });
const db = new DatabaseSync(mbtiles);
db.exec(`CREATE TABLE metadata (name TEXT, value TEXT);
  CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB);
  CREATE UNIQUE INDEX tile_index ON tiles (zoom_level, tile_column, tile_row);`);
const insert = db.prepare("INSERT INTO tiles VALUES (?, ?, ?, ?)");
const stats = {};
db.exec("BEGIN");
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
  const s = (stats[z] = { tiles: 0, before: 0, after: 0 });
  for (const [, x, y] of tilesCovering(BBOX, z)) {
    const tile = await archive.getZxy(z, x, y);
    if (!tile) continue;
    const before = new Uint8Array(tile.data);
    const cut = cutTile(before, RULES);
    s.before += gzipSync(before).length;
    if (!cut) continue;
    const gz = gzipSync(cut, { level: 9 });
    insert.run(z, x, 2 ** z - 1 - y, gz); // MBTiles rows count from the south (TMS)
    s.tiles++;
    s.after += gz.length;
  }
}
db.exec("COMMIT");
await close();

const layers = (metadata.vector_layers ?? [])
  .filter((l) => RULES[l.id])
  .map((l) => ({
    ...l,
    minzoom: Math.max(l.minzoom ?? MIN_ZOOM, MIN_ZOOM),
    maxzoom: Math.min(l.maxzoom ?? MAX_ZOOM, MAX_ZOOM),
    fields: Object.fromEntries(Object.entries(l.fields ?? {}).filter(([k]) => KEEP_PROPS.includes(k))),
  }));
const meta = {
  name: "Caltrip Bay",
  description: `Water, highways and major roads for the Bay Area, cut from the Protomaps basemap build ${build} (${metadata.version ?? "v4"}).`,
  attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
  format: "pbf",
  type: "baselayer",
  version: "1",
  minzoom: String(MIN_ZOOM),
  maxzoom: String(MAX_ZOOM),
  bounds: BBOX.join(","),
  center: `${(header.centerLon ?? -122.025).toFixed(4)},${(header.centerLat ?? 37.4).toFixed(4)},${MIN_ZOOM}`,
  json: JSON.stringify({ vector_layers: layers }),
};
const setMeta = db.prepare("INSERT INTO metadata VALUES (?, ?)");
for (const [k, v] of Object.entries(meta)) setMeta.run(k, v);
db.close();

// 3. Write the archive.
mkdirSync(dirname(OUT), { recursive: true });
rmSync(OUT, { force: true });
execFileSync(pmtiles, ["convert", mbtiles, OUT], { stdio: ["ignore", "ignore", "inherit"] });
execFileSync(pmtiles, ["verify", OUT], { stdio: "inherit" });
rmSync(mbtiles, { force: true });

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
for (const [z, s] of Object.entries(stats)) console.log(`  z${z}: ${s.tiles} tiles, ${kb(s.before)} → ${kb(s.after)}`);
const size = statSync(OUT).size;
console.log(`${relative(REPO, OUT)}: ${(size / 1024 / 1024).toFixed(2)} MB (budget ${(BUDGET / 1024 / 1024).toFixed(0)} MB), Protomaps build ${build}`);
if (size > BUDGET) {
  console.error("Over budget.");
  process.exit(1);
}
