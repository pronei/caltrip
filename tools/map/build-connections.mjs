// Connecting services at each station, from the 511 regional GTFS (operator RG: every Bay Area agency in one feed).
//
//   pnpm --filter @caltrip/map-tools connections   → apps/web/src/map/data/connections.json
//                                                    apps/web/public/map/connections/<station>.json
//   --gtfs-rg=<zip> uses a local feed instead of downloading one (TRANSIT_511_API_KEY).
//   --out=<dir> writes connections.json and connections/ into one folder instead (the tests do).
//   --today=YYYY-MM-DD the day the service dates are counted from (default: today in California).
//
// A route connects at a station when it stops within 350 m of it at least MIN_TRIPS times on a current weekday or
// Saturday: the first Wednesday and Saturday on or after today inside the feed (lib/gtfs.mjs › serviceDates). Each card
// says which ("daily", "weekdays", "weekends"); routes on the same days are one card per agency and mode.
// connections.json groups those routes per agency and mode for the Area tier's ConnectionCards. The per-station
// GeoJSON holds what the Area tier draws (lib/area.mjs): light rail as it runs, with its stops; rail and bus routes
// merged into the corridors they share, the busiest bus corridors only, dashed, each with its stop and a label.
// Highway 17 Express (Santa Cruz METRO) is not in 511's feeds, so it has no line here.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { areaFeatures } from "./lib/area.mjs";
import { boxAround, clipLine, distance, projector, round6, simplify } from "./lib/geo.mjs";
import { feed, openZip, rows, serviceDates, servicesOn, table } from "./lib/gtfs.mjs";
import { MAP_DATA, PUBLIC_MAP, REPO } from "./lib/paths.mjs";

const RADIUS = 350;
const HALF_BOX = 4000;
/** Bus routes drawn per station, and named per card; a card counts the rest in `more` and links to the agency. */
const BUSES_DRAWN = 6;
const MIN_TRIPS = 4; // drops owl runs, school trips and bus bridges that barely touch the station

// Display names and LogoWell abbreviations. Agencies supply their own marks later; until then a word stands in.
// The well is 36×28: words of five letters or fewer, two at most ("CAP COR").
const AGENCIES = {
  SC: ["VTA", "VTA"], SM: ["SamTrans", "SAM TRANS"], SF: ["Muni", "MUNI"], BA: ["BART", "BART"], CE: ["ACE", "ACE"],
  AM: ["Capitol Corridor", "CAP COR"], CM: ["Commute.org", "C.ORG"], DE: ["Dumbarton Express", "DB EXP"],
  MV: ["MVgo", "MVGO"], MC: ["Mountain View Community Shuttle", "MV CS"], MB: ["Mission Bay TMA", "MB TMA"],
  SS: ["South San Francisco Shuttle", "SSF"], SI: ["SFO", "SFO"],
};
const KIND = { 0: "lightrail", 1: "rail", 2: "rail", 3: "bus" };
/** The agencies that run trains. 511 has filed Commute.org's shuttles under a rail route type; anyone else's route is a bus. */
const RAIL_AGENCIES = new Set(["BA", "CE", "AM", "SF", "SC"]);
const kindOf = (r) => (RAIL_AGENCIES.has(r.agency_id) ? KIND[r.route_type] ?? "bus" : "bus");
const MODE_NAME = { SC: { lightrail: "Light Rail" }, SF: { lightrail: "Metro" } };
const BUS_NOUN = { SC: "buses", SM: "buses", SF: "buses", CM: "shuttles", MV: "shuttles", MB: "shuttles" };
// Rail summaries say where trains go from the station: the main trip headsigns (those covering 80% of trips,
// at most three), leaving out trips that end here. BART headsigns read "SFO / SF / Antioch": the last part is the end.
const destination = (h) => {
  const end = titleCase(h.trim().split(" / ").pop());
  return end === "San Francisco International Airport" ? "SFO" : end;
};
function towards(headsigns, stationName) {
  const here = stationName.toLowerCase();
  const list = [...headsigns]
    .filter(([h]) => !h.toLowerCase().includes(here) && !here.includes(h.toLowerCase()) && !/caltrain/i.test(h))
    .sort((a, b) => b[1] - a[1]);
  const total = list.reduce((n, [, c]) => n + c, 0);
  const keep = [];
  for (let covered = 0, i = 0; i < list.length && keep.length < 3 && covered < 0.8 * total; i++) keep.push(list[i][0]), (covered += list[i][1]);
  return keep.length ? `To ${keep.join(" · ")}` : "";
}
const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s);

// The map's stations (corridor.json), with names and positions from @caltrip/data.
const line = JSON.parse(readFileSync(join(MAP_DATA, "corridor.json"), "utf8"));
const data = JSON.parse(readFileSync(join(REPO, "packages/data/generated/caltrain.json"), "utf8"));
const corridor = { line: line.line, stations: line.stations.map((g) => ({ ...data.stations.find((s) => s.id === g.id), ...g })) };
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const outRoot = arg("out");
const today = arg("today") ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const zip = await openZip(await feed("RG"));
const [stops, routes, agencies] = await Promise.all(["stops.txt", "routes.txt", "agency.txt"].map((t) => table(zip, t)));
const agencyUrl = new Map(agencies.map((a) => [a.agency_id, a.agency_url]));
const routeOf = new Map(routes.map((r) => [r.route_id, r]));
const { weekday: WEEKDAY, saturday: SATURDAY } = await serviceDates(zip, new Date(`${today}T12:00:00Z`));
const onWeekday = await servicesOn(zip, WEEKDAY), onSaturday = await servicesOn(zip, SATURDAY);
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;

// Stops near each station (Caltrain's own excluded).
const near = new Map(); // stop_id → station ids
const stopOf = new Map();
for (const s of stops) {
  if (s.stop_id.startsWith("CT:") || !s.stop_lat) continue;
  const p = [+s.stop_lon, +s.stop_lat];
  for (const st of corridor.stations) {
    if (distance(p, [st.lon, st.lat]) > RADIUS) continue;
    (near.get(s.stop_id) ?? near.set(s.stop_id, new Set()).get(s.stop_id)).add(st.id);
    stopOf.set(s.stop_id, s);
  }
}

// Trips on either day that call at those stops.
const trips = new Map();
for await (const t of rows(zip, "trips.txt")) {
  if (t.route_id.startsWith("CT:")) continue;
  const wk = onWeekday.has(t.service_id), sa = onSaturday.has(t.service_id);
  if (wk || sa) trips.set(t.trip_id, { ...t, wk, sa });
}
const use = new Map(); // station → route → { trips: Set, weekday: Set, saturday: Set, shapes: Map<direction, Map<shape, count>>, stops: Set }
for await (const st of rows(zip, "stop_times.txt")) {
  const stations = near.get(st.stop_id);
  if (!stations) continue;
  const t = trips.get(st.trip_id);
  if (!t) continue;
  for (const station of stations) {
    const byRoute = use.get(station) ?? use.set(station, new Map()).get(station);
    const u = byRoute.get(t.route_id) ?? byRoute.set(t.route_id, { trips: new Set(), weekday: new Set(), saturday: new Set(), shapes: new Map(), stops: new Set(), headsigns: new Map() }).get(t.route_id);
    u.trips.add(t.trip_id);
    if (t.wk) u.weekday.add(t.trip_id);
    if (t.sa) u.saturday.add(t.trip_id);
    u.stops.add(st.stop_id);
    if (t.trip_headsign) u.headsigns.set(t.trip_headsign, (u.headsigns.get(t.trip_headsign) ?? 0) + 1);
    const dir = u.shapes.get(t.direction_id) ?? u.shapes.set(t.direction_id, new Map()).get(t.direction_id);
    if (t.shape_id) dir.set(t.shape_id, (dir.get(t.shape_id) ?? 0) + 1);
  }
}

/** A route's most used shape on the day, both directions counted: one line per route, not one per kerb. */
function mainShape(u) {
  const counts = new Map();
  for (const dir of u.shapes.values()) for (const [shape, n] of dir) counts.set(shape, (counts.get(shape) ?? 0) + n);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

// Shapes we need, then the shape points for only those.
const wanted = new Set();
const drawn = new Map(); // station → [{ route, u }]
for (const station of corridor.stations) {
  const list = [...(use.get(station.id) ?? new Map())]
    .map(([route, u]) => ({ route: routeOf.get(route), u }))
    .filter(({ route, u }) => route && AGENCIES[route.agency_id] && (u.weekday.size >= MIN_TRIPS || u.saturday.size >= MIN_TRIPS))
    .map((x) => ({ ...x, days: x.u.weekday.size >= MIN_TRIPS ? (x.u.saturday.size >= MIN_TRIPS ? "daily" : "weekdays") : "weekends" }))
    .sort((a, b) => b.u.trips.size - a.u.trips.size || (a.route.route_id < b.route.route_id ? -1 : 1));
  const names = new Set(list.map(({ route }) => `${route.agency_id}:${route.route_short_name}`));
  const variantOf = (r) => /^(.+?)(OWL|BUS|O)$/.exec(r.route_short_name)?.[1];
  for (let i = list.length - 1; i >= 0; i--) {
    const parent = variantOf(list[i].route);
    if (parent && names.has(`${list[i].route.agency_id}:${parent}`)) list.splice(i, 1);
  }
  const rail = list.filter((x) => kindOf(x.route) !== "bus");
  const buses = list.filter((x) => kindOf(x.route) === "bus").slice(0, BUSES_DRAWN);
  drawn.set(station.id, { all: list, draw: [...rail, ...buses] });
  for (const { u } of [...rail, ...buses]) {
    const shape = mainShape(u);
    if (shape) wanted.add(shape);
  }
}
const shapePts = new Map();
for await (const p of rows(zip, "shapes.txt")) {
  if (!wanted.has(p.shape_id)) continue;
  (shapePts.get(p.shape_id) ?? shapePts.set(p.shape_id, []).get(p.shape_id)).push([+p.shape_pt_sequence, +p.shape_pt_lon, +p.shape_pt_lat]);
}
for (const pts of shapePts.values()) pts.sort((a, b) => a[0] - b[0]);
await zip.close();

const label = (r) => {
  const [agency] = AGENCIES[r.agency_id];
  if (r.agency_id === "BA") return "BART";
  if (kindOf(r) === "bus") return r.route_short_name || r.route_long_name;
  if (r.agency_id === "AM") return r.route_long_name || "Capitol Corridor";
  if (r.agency_id === "CE") return "ACE";
  return `${agency} ${r.route_short_name || r.route_long_name}`;
};

// Cards: one per agency, mode and days.
const DAYS_ORDER = ["daily", "weekdays", "weekends"];
const cards = {};
for (const station of corridor.stations) {
  const groups = new Map();
  for (const { route, u, days } of drawn.get(station.id).all) {
    const kind = kindOf(route);
    const key = `${route.agency_id}:${kind}:${days}`;
    const g = groups.get(key) ?? groups.set(key, { agencyId: route.agency_id, kind, days, routes: [], trips: 0, headsigns: new Map() }).get(key);
    g.routes.push(route);
    g.trips += u.trips.size;
    for (const [h, n] of u.headsigns) {
      const to = destination(h);
      g.headsigns.set(to, (g.headsigns.get(to) ?? 0) + n);
    }
  }
  cards[station.id] = [...groups.values()]
    .sort((a, b) => (a.kind === "bus") - (b.kind === "bus") || DAYS_ORDER.indexOf(a.days) - DAYS_ORDER.indexOf(b.days) || b.trips - a.trips || (a.agencyId < b.agencyId ? -1 : 1))
    .map((g) => {
      const [agency, abbr] = AGENCIES[g.agencyId];
      // BART's lines come per direction (Red-N, Red-S); MVgo's routes per run (D - PM, D - AM).
      const all = [...new Set(g.routes.map((r) => (r.route_short_name || r.route_long_name).replace(/-[NS]$/, "").replace(/ - .*$/, "")))];
      const names = g.kind === "bus" ? all.slice(0, BUSES_DRAWN) : all;
      const more = all.length - names.length;
      const mode = MODE_NAME[g.agencyId]?.[g.kind];
      const noun = BUS_NOUN[g.agencyId];
      const name = g.kind === "bus" ? (noun ? `${agency} ${noun}` : agency)
        : mode ? `${agency} ${mode} · ${g.routes.map((r) => r.route_short_name).join(", ")}`
        : g.agencyId === "BA" ? `BART · ${names.join(", ")}` : agency;
      const summary = g.kind === "bus" ? names.join(" · ") : towards(g.headsigns, station.name);
      const href = g.routes.length === 1 && g.routes[0].route_url ? g.routes[0].route_url : agencyUrl.get(g.agencyId) || undefined;
      // `operator`: 511's own id for the agency, which the map matches a card to its system by (tools/map/lib/network.mjs
      // › SOURCES); `agency` is only its display name.
      return { agency, operator: g.agencyId, abbr, kind: g.kind, name, summary, routes: names, days: g.days, ...(more ? { more } : {}), trips: g.trips, href };
    });
}

// Geometry per station.
const proj = projector(37.4);
const outDir = outRoot ? join(outRoot, "connections") : join(PUBLIC_MAP, "connections");
mkdirSync(outDir, { recursive: true });
// Overwrite in place and drop only files for stations that are gone (a running dev server keeps serving the folder).
const keep = new Set(corridor.stations.map((s) => `${s.id}.json`));
for (const f of readdirSync(outDir)) if (!keep.has(f)) rmSync(join(outDir, f));
let bytes = 0;
for (const station of corridor.stations) {
  const box = boxAround([station.lon, station.lat], HALF_BOX);
  const features = [];
  for (const { route, u } of drawn.get(station.id).draw) {
    const parts = [];
    const coords = (shapePts.get(mainShape(u)) ?? []).map(([, lon, lat]) => [lon, lat]);
    for (const part of clipLine(coords, box)) parts.push(simplify(part, 3, proj).map(round6));
    if (!parts.length) continue;
    const kind = kindOf(route);
    features.push({
      type: "Feature",
      properties: { route: route.route_id, label: label(route), agency: AGENCIES[route.agency_id][0], kind, trips: u.trips.size },
      geometry: parts.length === 1 ? { type: "LineString", coordinates: parts[0] } : { type: "MultiLineString", coordinates: parts },
    });
    if (kind !== "bus") {
      const seen = new Set();
      for (const id of u.stops) {
        const s = stopOf.get(id);
        const name = s.stop_name.replace(/ \((Northbound|Southbound|Eastbound|Westbound)\)$/i, "");
        const key = `${route.agency_id}:${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        features.push({ type: "Feature", properties: { name, agency: AGENCIES[route.agency_id][0], kind, stop: true }, geometry: { type: "Point", coordinates: round6([+s.stop_lon, +s.stop_lat]) } });
      }
    }
  }
  const json = JSON.stringify({ type: "FeatureCollection", features: areaFeatures(features, [station.lon, station.lat], corridor.line) });
  writeFileSync(join(outDir, `${station.id}.json`), json + "\n");
  bytes += json.length;
}

const cardsFile = join(outRoot ?? MAP_DATA, "connections.json");
writeFileSync(cardsFile, `{
  "source": "511 SF Bay regional GTFS (operator RG): routes stopping within ${RADIUS} m of each station on ${iso(WEEKDAY)} and ${iso(SATURDAY)}",
  "weekday": "${WEEKDAY}",
  "saturday": "${SATURDAY}",
  "stations": {
${corridor.stations.map((s) => `    ${JSON.stringify(s.id)}: ${JSON.stringify(cards[s.id])}`).join(",\n")}
  }
}
`);
const counts = corridor.stations.map((s) => `${s.id} ${cards[s.id].length}`).join(", ");
console.log(`${relative(REPO, cardsFile)}: ${counts}`);
console.log(`${relative(REPO, outDir)}: ${corridor.stations.length} files, ${(bytes / 1024).toFixed(0)} KB`);
