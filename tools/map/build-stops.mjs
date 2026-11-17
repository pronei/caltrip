// Builds the BART and VTA light-rail station list for search on Stations: apps/web/public/places/stops.json (committed).
//
//   pnpm --filter @caltrip/map-tools stops
//   --gtfs-ba=<zip>, --gtfs-sc=<zip> use local feeds instead of downloading 511's (TRANSIT_511_API_KEY; --refresh downloads again)
//   --out=<file> writes somewhere else (the tests do)
//
// Sources: each agency's published GTFS through 511, operators BA (BART) and SC (VTA). Nothing is typed by hand: a stop is
// here because a rail route's trips stop at it. Station level means the parent station of a rail stop (GTFS
// location_type 1) or, where an agency publishes no parents (VTA light rail), the stop itself, with the platforms of
// one direction pair merged. Buses are out: only route types 0 (tram, light rail), 1 (metro) and 2 (rail), and their
// extended equivalents. Every stop is inside the corridor box the tiles use. The feed versions go in `about`.
// Budget: at most 15 KB gzip (check-assets.mjs holds it in `pnpm check`, without the network).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { feed, openZip, rows } from "./lib/gtfs.mjs";
import { BBOX, REPO, WEB } from "./lib/paths.mjs";

const STOPS_FILE = join(WEB, "public/places/stops.json");
const STOPS_MAX_GZIP_BYTES = 15 * 1024;
/** Platforms of one station, one per direction, are often 20–60 m apart under the same name: one stop within this distance. */
const SAME_STATION_METRES = 250;

/** `agency` is the slug @caltrip/data uses, `name` how the sources line names it. */
const SOURCES = [
  { operator: "BA", agency: "bart", name: "BART" },
  { operator: "SC", agency: "vta", name: "VTA light rail" },
];

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const out = arg("out") ?? STOPS_FILE;

const inBox = (s) => s.lon >= BBOX[0] && s.lon <= BBOX[2] && s.lat >= BBOX[1] && s.lat <= BBOX[3];
const fold = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s);
const metres = (a, b) => {
  const rad = Math.PI / 180;
  return Math.hypot((b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), (b.lat - a.lat) * rad) * 6371008.8;
};
const round = (n) => Math.round(n * 1e5) / 1e5; // about a metre
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** GTFS route_type: basic 0, 1, 2 and the extended rail (100s), urban rail (400s) and tram (900s) ranges. */
const isRail = (t) => {
  const n = Number(t);
  return n === 0 || n === 1 || n === 2 || (n >= 100 && n < 200) || (n >= 400 && n < 500) || (n >= 900 && n < 1000);
};

/** One agency's station-level rail stops and its feed's identity. */
async function readFeed({ operator, agency, name }) {
  const zip = await openZip(await feed(operator));
  try {
    const railRoutes = new Set();
    for await (const r of rows(zip, "routes.txt")) if (isRail(r.route_type)) railRoutes.add(r.route_id);
    if (!railRoutes.size) throw new Error(`${name} (${operator}): the feed has no rail routes; did route_type change?`);

    const railTrips = new Set();
    for await (const t of rows(zip, "trips.txt")) if (railRoutes.has(t.route_id)) railTrips.add(t.trip_id);

    const served = new Set();
    for await (const st of rows(zip, "stop_times.txt")) if (railTrips.has(st.trip_id)) served.add(st.stop_id);

    const all = new Map();
    for await (const s of rows(zip, "stops.txt")) all.set(s.stop_id, s);
    // A rail stop's station is its parent (a platform's parent may itself have one); a stop with none is its own station.
    const station = (s) => {
      for (let i = 0; i < 3 && s.parent_station && all.has(s.parent_station); i++) s = all.get(s.parent_station);
      return s;
    };
    const stations = new Map();
    for (const id of served) {
      const s = all.get(id);
      if (s) stations.set(station(s).stop_id, station(s));
    }

    const stops = [...stations.values()]
      .map((s) => ({ id: s.stop_id, name: titleCase(s.stop_name.trim()), lat: Number(s.stop_lat), lon: Number(s.stop_lon) }))
      .filter((s) => s.name && Number.isFinite(s.lat) && Number.isFinite(s.lon) && inBox(s))
      .sort((a, b) => byCodeUnit(a.id, b.id));

    // Directional platforms published as separate stops: the same name nearby is one station, at their mean position.
    const merged = [];
    for (const s of stops) {
      const twin = merged.find((m) => fold(m.name) === fold(s.name) && metres(m.at, s) < SAME_STATION_METRES);
      if (twin) twin.members.push(s);
      else merged.push({ ...s, at: s, members: [s] });
    }
    const result = merged.map((m) => ({
      id: `${agency}:${m.id}`,
      name: m.name,
      agency,
      lat: round(m.members.reduce((n, s) => n + s.lat, 0) / m.members.length),
      lon: round(m.members.reduce((n, s) => n + s.lon, 0) / m.members.length),
    }));
    if (!result.length) throw new Error(`${name} (${operator}): no rail station inside the corridor box; is this the right feed?`);

    // The feed's own identity, so every stop traces to a version.
    let info = {};
    if (zip.has("feed_info.txt")) for await (const r of rows(zip, "feed_info.txt")) { info = r; break; }
    const version = info.feed_version || (info.feed_start_date && info.feed_end_date ? `${info.feed_start_date}–${info.feed_end_date}` : "");
    if (!version) throw new Error(`${name} (${operator}): the feed has no feed_info.txt version or dates to record`);
    const source = { agency, name, operator, publisher: info.feed_publisher_name || "511 SF Bay", version, start: info.feed_start_date || "", end: info.feed_end_date || "", stations: result.length };
    return { source, stops: result };
  } finally {
    await zip.close();
  }
}

const feeds = [];
for (const s of SOURCES) feeds.push(await readFeed(s)); // one at a time: two requests of 511's 60 an hour

const stops = feeds.flatMap((f) => f.stops).sort((a, b) => byCodeUnit(a.agency, b.agency) || byCodeUnit(a.name, b.name) || byCodeUnit(a.id, b.id));
const about = { bbox: BBOX, sources: feeds.map((f) => f.source) };
// One stop per line, so a rebuild diffs by station.
const text = `{"about":${JSON.stringify(about)},\n"stops":[\n${stops.map((s) => JSON.stringify(s)).join(",\n")}\n]}\n`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, text);

const gz = gzipSync(text, { level: 9 }).length;
console.log(`${relative(REPO, out)}: ${feeds.map((f) => `${f.source.name} ${f.source.stations} (feed ${f.source.version})`).join(", ")}; ${(text.length / 1024).toFixed(1)} KB, ${(gz / 1024).toFixed(1)} KB gzip (budget ${STOPS_MAX_GZIP_BYTES / 1024} KB)`);
if (gz > STOPS_MAX_GZIP_BYTES) {
  console.error("Over budget.");
  process.exit(1);
}
