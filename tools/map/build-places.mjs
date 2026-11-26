// Builds the place gazetteer for search on Stations: apps/web/public/places/places.json (committed).
//
//   pnpm --filter @caltrip/map-tools places
//   --build=YYYYMMDD picks the Protomaps daily build (default: the newest raw extract already in .cache, else the newest build)
//   --zcta=YYYY picks the Census Gazetteer year (default 2025)
//
// Sources, both free to redistribute:
//   - OpenStreetMap names (ODbL) from the `places` and `pois` layers of a raw z7–14 Protomaps extract of the corridor
//     (`.cache/protomaps-<build>-z7-14.pmtiles`), read at z14 before anything is cut away. The tiles now cover the
//     whole Bay and cache their own extract (`protomaps-<build>-bay-z7-14.pmtiles`); places stay on the corridor.
//   - ZIP codes: US Census ZCTA Gazetteer internal points (public domain).
// Every place is inside the corridor box the tiles use. No street addresses: there is no geocoder behind this.
// Budget: at most 150 KB gzip (check-assets.mjs holds it in `pnpm check`).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { createInterface } from "node:readline";
import { gunzipSync, gzipSync } from "node:zlib";
import { PbfReader } from "pbf";
import { openArchive, tilesCovering } from "./lib/archive.mjs";
import { BBOX, CACHE, REPO, WEB } from "./lib/paths.mjs";
import { pmtilesCli } from "./lib/pmtiles-cli.mjs";
import { openZip } from "./lib/zip.mjs";

/** Where the gazetteer goes, and its budget (check-assets.mjs holds the same numbers). */
const PLACES_FILE = join(WEB, "public/places/places.json");
const PLACES_MAX_GZIP_BYTES = 150 * 1024;

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const Z = 14;
mkdirSync(CACHE, { recursive: true });

// --- OpenStreetMap, via the cached Protomaps extract ------------------------------------------------------------

async function newestBuild() {
  const res = await fetch("https://build-metadata.protomaps.dev/builds.json");
  if (!res.ok) throw new Error(`build-metadata.protomaps.dev: HTTP ${res.status}`);
  return (await res.json()).map((b) => b.key.replace(".pmtiles", "")).sort().at(-1);
}

const cached = readdirSync(CACHE).map((f) => /^protomaps-(\d{8})-z7-14\.pmtiles$/.exec(f)?.[1]).filter(Boolean).sort();
const build = arg("build") ?? cached.at(-1) ?? (await newestBuild());
if (!/^\d{8}$/.test(build)) throw new Error(`--build must be YYYYMMDD, got ${build}`);
const raw = join(CACHE, `protomaps-${build}-z7-14.pmtiles`);
if (!existsSync(raw)) {
  // The corridor's raw extract, as `tiles` made it before the tiles widened to the Bay.
  console.log(`Extracting z7–14 for ${BBOX.join(",")} from the ${build} Protomaps build`);
  execFileSync(await pmtilesCli(), ["extract", `https://build.protomaps.com/${build}.pmtiles`, raw, `--bbox=${BBOX.join(",")}`, "--minzoom=7", "--maxzoom=14", "--quiet"], { stdio: "inherit" });
}

/** Layer `places` kinds we keep, and what we call them. */
const PLACE_KINDS = { locality: (p) => (p.kind_detail === "city" ? "city" : "town"), macrohood: () => "neighbourhood", neighbourhood: () => "neighbourhood" };
/**
 * Layer `pois`: the kinds riders ask for, with the deepest Protomaps `min_zoom` kept (lower is more prominent;
 * "large parks" are the ones the basemap labels by z13).
 */
const POI_KINDS = {
  university: ["university", 15], college: ["college", 14],
  hospital: ["hospital", 15],
  aerodrome: ["airport", 15],
  stadium: ["stadium", 15], arena: ["stadium", 15], // Chase Center, SAP Center and Oakland Arena sit at min_zoom 15
  events_venue: ["venue", 14], conference_centre: ["venue", 15], exhibition_centre: ["venue", 15], concert_hall: ["venue", 15],
  museum: ["museum", 15], aquarium: ["attraction", 15], zoo: ["attraction", 15], theme_park: ["attraction", 15], attraction: ["attraction", 14],
  park: ["park", 13], nature_reserve: ["park", 12], national_park: ["park", 15], garden: ["park", 13],
  mall: ["shopping", 14],
  // `railway` is mostly landuse (yards, depots), so it only counts when the name says it is a station: RAILWAY_NAME.
  station: ["station", 15], railway: ["station", 15], halt: ["station", 15], light_rail: ["station", 15],
};
/** Rail stations only: Protomaps files platforms, yards, depots and car parks under the same kinds. */
const NOT_A_STATION = /parking|garage|yard|maintenance|employee|platform|lot\b|\b(facility|division|terminal|gateway|railroad|company|depot)\b|metro east/i;
const RAILWAY_NAME = /\b(station|transit center)\b/i;
/**
 * Stadium and arena kinds also hold school and college grounds: running tracks, numbered diamonds, fields, courts, gyms
 * and auditoriums are no one's destination. School stadiums with stands (Levi's-style names ending in Stadium or Arena) stay.
 */
const NOT_AN_ARENA = /\b(tracks?|diamonds?|fields?|courts?|gym|gymnasium|natatorium|auditorium|practice|grandstands?|complex|tennis|volleyball|high|college of)\b/i;
/** A rail station this close to a Caltrain station is one of Caltrain's own (or shares its site): the station results already list it. */
const CALTRAIN_SITE_METRES = 400;

function readTile(buf) {
  const layers = [];
  new PbfReader(buf).readFields((tag, _, pbf) => {
    if (tag !== 3) return;
    layers.push(pbf.readMessage((t, l, p) => {
      if (t === 1) l.name = p.readString();
      else if (t === 2) l.features.push(p.readMessage((ft, f, fp) => {
        if (ft === 2) fp.readPackedVarint(f.tags);
        else if (ft === 3) f.type = fp.readVarint();
        else if (ft === 4) fp.readPackedVarint(f.geometry);
      }, { tags: [], type: 0, geometry: [] }));
      else if (t === 3) l.keys.push(p.readString());
      else if (t === 4) l.values.push(p.readMessage((vt, v, vp) => {
        v.v = vt === 1 ? vp.readString() : vt === 2 ? vp.readFloat() : vt === 3 ? vp.readDouble() : vt === 6 ? vp.readSVarint() : vt === 7 ? vp.readBoolean() : vp.readVarint();
      }, {}).v);
      else if (t === 5) l.extent = p.readVarint();
    }, { name: "", extent: 4096, keys: [], values: [], features: [] }));
  }, null);
  return layers;
}

/** The first point of a point feature, as [lon, lat]. */
function point(f, extent, z, x, y) {
  if (f.type !== 1 || f.geometry.length < 3) return null;
  const zig = (n) => (n >>> 1) ^ -(n & 1);
  const px = (x + zig(f.geometry[1]) / extent) / 2 ** z;
  const py = (y + zig(f.geometry[2]) / extent) / 2 ** z;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * py))) * 180) / Math.PI;
  return [px * 360 - 180, lat];
}

const inBox = ([lon, lat]) => lon >= BBOX[0] && lon <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3];
const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const osm = [];
const { archive, close } = await openArchive(raw);
for (const [, x, y] of tilesCovering(BBOX, Z)) {
  const tile = await archive.getZxy(Z, x, y);
  if (!tile) continue;
  let buf = new Uint8Array(tile.data);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  for (const layer of readTile(buf)) {
    if (layer.name !== "places" && layer.name !== "pois") continue;
    for (const f of layer.features) {
      const p = {};
      for (let i = 0; i < f.tags.length; i += 2) p[layer.keys[f.tags[i]]] = layer.values[f.tags[i + 1]];
      if (!p.name) continue;
      const at = point(f, layer.extent, Z, x, y);
      if (!at || !inBox(at)) continue;
      let kind;
      if (layer.name === "places") kind = PLACE_KINDS[p.kind]?.(p);
      else {
        const rule = POI_KINDS[p.kind];
        if (rule && (p.min_zoom ?? 99) <= rule[1]) kind = rule[0];
        if (kind === "station" && (NOT_A_STATION.test(p.name) || (p.kind === "railway" && !RAILWAY_NAME.test(p.name)))) kind = undefined;
        if (kind === "stadium" && NOT_AN_ARENA.test(p.name)) kind = undefined;
      }
      if (!kind) continue;
      const alt = new Set();
      if (p.iata) alt.add(String(p.iata));
      if (p["name:en"] && fold(p["name:en"]) !== fold(p.name)) alt.add(p["name:en"]);
      osm.push({ name: p.name, kind, lat: at[1], lon: at[0], alt: [...alt], minZoom: p.min_zoom ?? 99, population: p.population ?? 0 });
    }
  }
}
await close();

// --- ZIP codes, from the Census ZCTA Gazetteer ------------------------------------------------------------------

const year = arg("zcta") ?? "2025";
const zctaZip = join(CACHE, `${year}_Gaz_zcta_national.zip`);
if (!existsSync(zctaZip) || process.argv.includes("--refresh")) {
  const url = `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${year}_Gazetteer/${year}_Gaz_zcta_national.zip`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(zctaZip, Buffer.from(await res.arrayBuffer()));
}
const zips = [];
const zip = await openZip(zctaZip);
let header = null;
for await (const line of createInterface({ input: await zip.stream(`${year}_Gaz_zcta_national.txt`), crlfDelay: Infinity })) {
  const cols = line.split(/[\t|]/).map((c) => c.trim()); // tab-separated until 2024, "|" from 2025
  if (!header) { header = cols; continue; }
  const row = Object.fromEntries(header.map((h, i) => [h, cols[i]]));
  const at = [Number(row.INTPTLONG), Number(row.INTPTLAT)];
  if (/^\d{5}$/.test(row.GEOID) && inBox(at)) zips.push({ name: row.GEOID, kind: "zip", lat: at[1], lon: at[0], alt: [] });
}
await zip.close();
if (!zips.length) throw new Error(`No ZCTAs inside the corridor in the ${year} Gazetteer: did the file's columns change?`);

// --- Tidy: duplicates, the town each place is in, rounding and order -------------------------------------------

const R = 6371008.8, rad = Math.PI / 180;
const metres = (a, b) => {
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
};

// Caltrain's own stations are already the station results: no place card for them (nor "Lawrence Caltrain Station").
const caltrain = JSON.parse(readFileSync(join(REPO, "packages/data/generated/caltrain.json"), "utf8")).stations;
const caltrainSite = (p) => p.kind === "station" && (/caltrain/i.test(p.name) || caltrain.some((st) => metres(st, p) < CALTRAIN_SITE_METRES));
const dropped = osm.filter(caltrainSite).map((p) => p.name);
osm.splice(0, osm.length, ...osm.filter((p) => !caltrainSite(p)));

// The same name and kind within 2 km is one place (tile buffers repeat points; OSM often has a park as both a node and an area).
// Ties in code-unit order, not localeCompare: the machine's ICU locale must not change which twin is kept.
osm.sort((a, b) => a.minZoom - b.minZoom || b.population - a.population || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const kept = [];
for (const p of osm) {
  const twin = kept.find((k) => k.kind === p.kind && fold(k.name) === fold(p.name) && metres(k, p) < 2000);
  if (twin) { for (const a of p.alt) if (!twin.alt.includes(a)) twin.alt.push(a); continue; }
  kept.push(p);
}

// `city` tells duplicates apart: the nearest incorporated town or city (OSM localities with 5,000 people or more).
const towns = kept.filter((p) => (p.kind === "city" || p.kind === "town") && p.population >= 5000);
const nearestTown = (p) => towns.reduce((best, t) => (metres(p, t) < metres(p, best) ? t : best), towns[0]).name;

const round = (n) => Math.round(n * 1e5) / 1e5; // about a metre
const all = [...kept, ...zips].map((p) => {
  const out = { name: p.name, kind: p.kind, lat: round(p.lat), lon: round(p.lon) };
  if (p.alt.length) out.alt = [...p.alt].sort();
  if (p.kind !== "city" && !(p.kind === "town" && p.population >= 5000)) out.city = nearestTown(p);
  if (out.city && fold(out.city) === fold(out.name)) delete out.city;
  return out;
});
all.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : a.lat - b.lat || a.lon - b.lon));

const doc = {
  about: {
    bbox: BBOX,
    sources: [
      { name: "OpenStreetMap via the Protomaps basemap", licence: "ODbL 1.0", attribution: "© OpenStreetMap contributors", build },
      { name: `US Census Bureau ${year} Gazetteer, ZIP Code Tabulation Areas`, licence: "Public domain", year: Number(year) },
    ],
  },
  places: all,
};
// One place per line, so a rebuild diffs by place.
const text = `{"about":${JSON.stringify(doc.about)},\n"places":[\n${all.map((p) => JSON.stringify(p)).join(",\n")}\n]}\n`;
mkdirSync(dirname(PLACES_FILE), { recursive: true });
writeFileSync(PLACES_FILE, text);

const gz = gzipSync(text, { level: 9 }).length;
const counts = Object.entries(all.reduce((c, p) => ((c[p.kind] = (c[p.kind] ?? 0) + 1), c), {})).map(([k, n]) => `${k} ${n}`).join(", ");
console.log(`Left out as Caltrain\u2019s own: ${[...new Set(dropped)].sort().join(", ") || "none"}`);
console.log(`${relative(REPO, PLACES_FILE)}: ${all.length} places (${counts}), ${(text.length / 1024).toFixed(0)} KB, ${(gz / 1024).toFixed(1)} KB gzip (budget ${PLACES_MAX_GZIP_BYTES / 1024} KB); Protomaps ${build}, ZCTA ${year}`);
if (gz > PLACES_MAX_GZIP_BYTES) {
  console.error("Over budget.");
  process.exit(1);
}
