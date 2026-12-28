// The network a Caltrain rider can change to, read from 511's regional GTFS (operator RG): systems, their lines (the
// agency's colour, a simplified shape, the stops in travel order with each one's distance along it), stations, and
// which Caltrain stations connect to which systems. Pure: GTFS tables in, plain objects out; build-network.mjs writes
// them. Types: packages/data/src/network/types.ts. Rules: docs/data/network.md › Network.
//
// Deterministic: nothing depends on row order (every choice is sorted, ties broken by id in code-unit order), every
// coordinate is rounded to 5 decimals and every distance to whole metres, so the same feed builds the same bytes.
import { clipLine, distance, projector, simplify } from "./geo.mjs";
import { feedRange, rows, servicesOn, table } from "./gtfs.mjs";
import { titleCase } from "./names.mjs";

const SYSTEM_ORDER = ["caltrain", "bart", "vta", "muni", "ferry", "rail"];

/** Where each system comes from in the regional feed. Caltrain comes from the corridor (build-corridor.mjs) instead. */
// Route types are GTFS's basic ones and their extended equivalents (rail 100s, metro 400s, tram 900s, ferry 1200),
// so an agency that switches between the two doesn't vanish; buses (3, 700s) never qualify.
export const SOURCES = [
  { system: "bart", operators: ["BA"], routeTypes: ["1", "2", "400", "401"], groupBy: "color" },
  // VTA's special-event services (Event-Green, Event-Orange, Event-Special) run on the regular lines' track.
  { system: "vta", operators: ["SC"], routeTypes: ["0", "900"], skip: /^event\b/i },
  { system: "muni", operators: ["SF"], routeTypes: ["0", "900"], shortNames: ["J", "K", "L", "M", "N", "T"] },
  // Ferries and regional rail publish codes as short names ("VJO", "CC"): their long names are what riders read.
  { system: "ferry", operators: ["SB", "GF"], routeTypes: ["4", "1200"], timetable: true, name: "long" },
  { system: "rail", operators: ["CE", "AM"], routeTypes: ["2", "100", "102", "106"], timetable: true, name: "long" },
];
/** A Caltrain station connects to a system with a station this close. */
export const INTERCHANGE_METRES = 450;
/** Stops of one system sharing a name this close are one station (a platform per direction). */
export const SAME_STATION_METRES = 250;
/**
 * Stops of one system that a route serves in opposite directions this close are one station, whatever they are called
 * (Muni names a stop's two platforms differently: "Metro Van Ness Station" and "Van Ness Station Outbound"; #225).
 */
export const OPPOSITE_PLATFORM_METRES = 60;
/** …and this close when they also name the same streets, in either order ("4th St & King St", "King St & 4th St"): a far-side stop across a junction. */
export const OPPOSITE_CROSS_METRES = 150;
/** `splitPlatforms`: this many pairs in a system can be real neighbours. A build that joined none had 19, all Muni's (before #225); now there are none. */
export const SPLIT_PAIRS_ALLOWED = 5;
export const SIMPLIFY_METRES = 15;
/**
 * Rank (docs/data/network.md › Rank): 0 a place to change between systems, a line's first or last stop, or where two
 * of a system's lines part; 1 a Caltrain Express stop, or, for the other systems, a station on two or more lines or in
 * the busiest third of its system by weekday trips; 2 the rest. The map shows stations by it as a rider zooms in.
 */
export const BUSIEST_SHARE = 1 / 3;
/** Placing a stop on its line: the first pass of the shape within this much of the nearest one, so a line that doubles back keeps travel order. */
const PLACE_SLACK_METRES = 25;
const CALTRAIN = { operators: ["CT"], color: "#15171c" };
/**
 * A line whose route publishes no colour has none (""): the map draws it in its system's token, which reads in both
 * themes. A hex here would be one theme's ink, and with that system alone it was drawn dark on the dark canvas.
 */
const NO_COLOUR = "";

const r5 = (n) => Math.round(n * 1e5) / 1e5;
const at5 = ([lon, lat]) => [r5(lon), r5(lat)];
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const slug = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const unprefix = (id) => (id.includes(":") ? id.slice(id.indexOf(":") + 1) : id);
const fold = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Names that are one station's: folded, without a last word "station" ("Fremont Station" and "Fremont", ACE's and the Capitol Corridor's stops 4 m apart). */
const sameName = (a, b) => fold(a).replace(/ station$/, "") === fold(b).replace(/ station$/, "");
// A platform's direction is not part of its station's name: "(Northbound)", " Outbound", "/Downtown", and Muni's "Metro " before a subway station.
const stationName = (s) => titleCase(s.trim()).replace(/ \((northbound|southbound|eastbound|westbound|inbound|outbound)\)$/i, "").replace(/(\/| )(downtown|inbound|outbound|northbound|southbound|eastbound|westbound)$/i, "").replace(/^metro (?=\S)/i, "");
/** The streets a stop's name joins, folded and in one order: "King St & 4th St" and "4th St & King St" are the same junction. */
const crossOf = (name) => (name.includes("&") ? name.split("&").map(fold).sort().join("|") : "");
const inside = (bbox, [lon, lat]) => lon >= bbox[0] && lon <= bbox[2] && lat >= bbox[1] && lat <= bbox[3];
const agencyOf = (r) => r.agency_id || r.route_id.split(":")[0];
const isDir0 = (t) => t.direction_id === "0" || t.direction_id === "";
const hhmm = (t) => {
  const [h, m] = t.trim().split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
};
const lengthOf = (coords) => {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += distance(coords[i - 1], coords[i]);
  return m;
};
const dedupe = (coords) => coords.filter((p, i) => !i || p[0] !== coords[i - 1][0] || p[1] !== coords[i - 1][1]);

/**
 * Places points on a polyline one after another, each no earlier than the last: of the passes within
 * PLACE_SLACK_METRES of the nearest, the first. Returns metres from the start.
 */
function placer(coords, proj) {
  const pts = coords.map(proj.to);
  const seg = [], cum = [0];
  for (let i = 0; i < coords.length - 1; i++) (seg[i] = distance(coords[i], coords[i + 1])), (cum[i + 1] = cum[i] + seg[i]);
  let from = { index: 0, t: 0 };
  return (point) => {
    const p = proj.to(point);
    const found = [];
    let best = Infinity;
    for (let i = from.index; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
      let t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
      if (i === from.index && t < from.t) t = from.t;
      const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      found.push([i, t, d]);
      if (d < best) best = d;
    }
    if (!found.length) return cum.at(-1);
    const [index, t] = found.find(([, , d]) => d <= best + PLACE_SLACK_METRES);
    from = { index, t };
    return cum[index] + t * seg[index];
  };
}

/** A shape as drawn: inside the box (its longest part there), rounded, simplified. */
function drawn(coords, bbox, proj) {
  const parts = clipLine(coords, bbox).sort((a, b) => lengthOf(b) - lengthOf(a));
  if (!parts.length) return [];
  return simplify(dedupe(parts[0].map(at5)), SIMPLIFY_METRES, proj);
}

/**
 * Stations of one system from the stops its trips serve: a stop's top parent station where it has one; those and
 * parentless stops are one station when they share a name (`sameName`) within SAME_STATION_METRES, or when a route
 * pass them in opposite directions (`dirsOf`: stop id → the directions, 0 and 1, trips pass it in) within OPPOSITE_PLATFORM_METRES, or
 * OPPOSITE_CROSS_METRES where they name the same streets: the two platforms of one stop, called differently (#225).
 * Ids and positions never depend on row order.
 */
function stationsOf(system, served, stopById, bbox, dirsOf = new Map()) {
  const rootOf = (s) => {
    for (let i = 0; i < 3 && s.parent_station && stopById.has(s.parent_station); i++) s = stopById.get(s.parent_station);
    return s;
  };
  const members = new Map(); // root id → member stop ids
  for (const id of served) {
    const s = stopById.get(id);
    if (!s) continue;
    const root = rootOf(s);
    const m = members.get(root.stop_id) ?? members.set(root.stop_id, new Set([root.stop_id])).get(root.stop_id);
    m.add(id);
  }
  const roots = [...members.keys()].sort(byCode).map((id) => {
    const s = stopById.get(id);
    const dirs = new Set([...members.get(id)].flatMap((m) => [...(dirsOf.get(m) ?? [])]));
    return { s, p: [+s.stop_lon, +s.stop_lat], name: stationName(s.stop_name), dirs };
  });
  // The two platforms of one stop: trips run past one in direction 0 and past the other in direction 1. Not the same
  // route: at a junction one platform is the J's and the other's the N's (Church St & Duboce Ave, Duboce Ave & Church St).
  const opposite = (a, b) => (a.dirs.has(0) && b.dirs.has(1)) || (a.dirs.has(1) && b.dirs.has(0));
  const same = (a, b) => {
    const d = distance(a.p, b.p);
    if (sameName(a.name, b.name) && d < SAME_STATION_METRES) return true;
    if (!opposite(a, b)) return false;
    return d < OPPOSITE_PLATFORM_METRES || (d < OPPOSITE_CROSS_METRES && crossOf(a.name) !== "" && crossOf(a.name) === crossOf(b.name));
  };
  // Single linkage over the roots in id order (union-find): the groups don't depend on row order or on which root came first.
  const parent = roots.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) if (same(roots[i], roots[j])) parent[find(j)] = find(i);
  const byGroup = new Map();
  roots.forEach((r, i) => (byGroup.get(find(i)) ?? byGroup.set(find(i), []).get(find(i))).push(r));
  const groups = [...byGroup.values()].map((rs) => ({ roots: rs.map((r) => r.s) }));
  const stations = [];
  const taken = new Set();
  for (const g of groups) {
    const parents = g.roots.filter((s) => s.location_type === "1");
    const key = (parents[0] ?? g.roots[0]);
    const pos = parents.length ? [[+key.stop_lon, +key.stop_lat]] : g.roots.map((s) => [+s.stop_lon, +s.stop_lat]);
    const [lon, lat] = at5([pos.reduce((n, p) => n + p[0], 0) / pos.length, pos.reduce((n, p) => n + p[1], 0) / pos.length]);
    if (!inside(bbox, [lon, lat])) continue;
    let id = `${system}:${slug(unprefix(key.stop_id))}`;
    for (let n = 2; taken.has(id); n++) id = `${system}:${slug(unprefix(key.stop_id))}-${n}`;
    taken.add(id);
    const stopIds = [...new Set(g.roots.flatMap((r) => [...members.get(r.stop_id)]))].sort(byCode);
    stations.push({ id, name: stationName(key.stop_name), lon, lat, stopIds });
  }
  return stations.sort((a, b) => byCode(a.id, b.id));
}

/**
 * One line's name from its routes: BART's per-direction routes ("Red-N", "Red-S") lose their direction. `long` prefers
 * the long name. Ids are made from the short one (`long` false), which agencies change less often than the words.
 */
function lineName(routes, groupBy, long) {
  const names = routes.map((r) => {
    const n = ((long ? r.route_long_name || r.route_short_name : r.route_short_name || r.route_long_name) || unprefix(r.route_id)).trim();
    return groupBy === "color" ? n.replace(/[-\s](N|S|NB|SB)$/i, "") : n;
  });
  const count = new Map();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || byCode(a[0], b[0]))[0][0];
}

/**
 * Stations where two of a system's lines part (or meet): for each pair of lines, the ends of every stretch they share.
 * A stretch is the stations both serve, in order along one line and next to each other along the other; it breaks
 * where both lines go somewhere of their own in between, so a stop one of them skips doesn't end it. A single shared
 * station (two lines crossing) is a stretch of one, both ends.
 */
export function partings(lines) {
  const seqs = lines.map((l) => {
    const pos = new Map();
    for (const { station } of l.stops) if (!pos.has(station)) pos.set(station, pos.size);
    return pos;
  });
  const out = new Set();
  for (let i = 0; i < seqs.length; i++) {
    for (let j = i + 1; j < seqs.length; j++) {
      const a = seqs[i], b = seqs[j];
      const shared = [...a.keys()].filter((s) => b.has(s));
      if (!shared.length) continue;
      const inB = new Map([...shared].sort((x, y) => b.get(x) - b.get(y)).map((s, k) => [s, k]));
      let start = shared[0];
      for (let k = 0; k < shared.length; k++) {
        const here = shared[k], next = shared[k + 1];
        const breaks = next === undefined
          || Math.abs(inB.get(next) - inB.get(here)) !== 1
          || (a.get(next) - a.get(here) > 1 && Math.abs(b.get(next) - b.get(here)) > 1);
        if (!breaks) continue;
        out.add(start).add(here);
        start = next;
      }
    }
  }
  return out;
}

/**
 * Every station's rank, by id (BUSIEST_SHARE above has the rule). `systems` carry `trips` (station id → weekday
 * trips) and Caltrain's stations `express`. A Caltrain station changes where `interchanges` (450 m, then the hand
 * list) says; another system's station where another system's station is within 450 m (not counting a Caltrain
 * station the hand list removes that system from), or where it is its system's nearest to a Caltrain station the hand
 * list adds it to. Nothing depends on row order: every test is a property of the station, not of its neighbours' order.
 */
export function ranks(systems, interchanges) {
  const rank = new Map();
  const ct = systems.find((s) => s.id === "caltrain");
  const others = systems.filter((s) => s.id !== "caltrain");
  const changes = new Set();
  for (const s of others) {
    for (const x of s.stations) {
      const p = [x.lon, x.lat];
      const nearOther = others.some((o) => o !== s && o.stations.some((y) => distance(p, [y.lon, y.lat]) <= INTERCHANGE_METRES));
      const nearCaltrain = (ct?.stations ?? []).some((c) => (interchanges[c.id] ?? []).includes(s.id) && distance(p, [c.lon, c.lat]) <= INTERCHANGE_METRES);
      if (nearOther || nearCaltrain) changes.add(x.id);
    }
  }
  // The hand list's additions: that system's nearest station to the Caltrain station changes there too.
  for (const c of ct?.stations ?? []) {
    for (const id of interchanges[c.id] ?? []) {
      const near = (others.find((s) => s.id === id)?.stations ?? [])
        .map((x) => [x.id, distance([c.lon, c.lat], [x.lon, x.lat])])
        .sort((a, b) => a[1] - b[1] || byCode(a[0], b[0]))[0];
      if (near) changes.add(near[0]);
    }
  }
  for (const s of systems) {
    const ends = new Set(s.lines.flatMap((l) => (l.stops.length ? [l.stops[0].station, l.stops.at(-1).station] : [])));
    const parts = partings(s.lines);
    const lines = new Map();
    for (const l of s.lines) for (const st of new Set(l.stops.map((x) => x.station))) lines.set(st, (lines.get(st) ?? 0) + 1);
    // The busiest third, placed as in a competition (stations with the same trips share a place, 1 + those with more):
    // a place in the first third of the system's stations, with some station having fewer, so where all tie none is.
    const counts = s.stations.map((x) => s.trips?.get(x.id) ?? 0);
    const fewest = Math.min(...counts);
    const busiest = (n) => n > fewest && 1 + counts.filter((m) => m > n).length <= s.stations.length * BUSIEST_SHARE;
    for (const x of s.stations) {
      const change = s.id === "caltrain" ? Boolean(interchanges[x.id]?.length) : changes.has(x.id);
      const first = change || ends.has(x.id) || parts.has(x.id);
      const second = s.id === "caltrain" ? Boolean(x.express) : (lines.get(x.id) ?? 0) >= 2 || busiest(s.trips?.get(x.id) ?? 0);
      rank.set(x.id, first ? 0 : second ? 1 : 2);
    }
  }
  return rank;
}

/**
 * BART's own platform ids from its own GTFS (#189): each platform (`location_type` 0) with a `stop_code` gives
 * `stop_code → [stop_id]`. The code is the id 511's regional feed uses for the same platform ("906403"), and the
 * stop_id ("W40-3") is what BART's own real-time feed names it by. Parents, entrances and rows with no code are left out.
 */
export async function bartPlatformIds(zip) {
  const out = new Map();
  for await (const r of rows(zip, "stops.txt")) {
    const code = r.stop_code?.trim();
    if (!code || !r.stop_id || (r.location_type || "0") !== "0") continue;
    (out.get(code) ?? out.set(code, []).get(code)).push(r.stop_id.trim());
  }
  return out;
}

/**
 * `zip` from openZip. `caltrain` is `{ line: LngLat[], stations: { id, name, at, measure, express }[] }`. Dates are "YYYYMMDD".
 * `overrides` is tools/map/interchanges.json: `{ add, remove }`, each `{ [caltrainStationId]: SystemId[] }`.
 * `bartIds` is `bartPlatformIds`' answer: each BART station gets its platforms' own ids beside the regional ones.
 * `version` names the feed where its feed_info.txt has no feed_version (build-network.mjs passes the zip's fingerprint).
 * Returns `{ network, timetables, notes }`; `notes` are things worth printing (a line with no colour of its own).
 */
export async function readNetwork(zip, { caltrain, weekday, saturday, sunday, overrides = { add: {}, remove: {} }, built, bbox, version: fallbackVersion, bartIds }) {
  const proj = projector(37.7);
  // The feed's version: feed_info.txt's, else the one given, else its service range (feed_info's dates or the calendar's span).
  let info = {};
  if (zip.has("feed_info.txt")) for await (const r of rows(zip, "feed_info.txt")) { info = r; break; }
  const version = info.feed_version || fallbackVersion || (await feedRange(zip)).join("–");

  // Routes: each system's, and Caltrain's own (for the feed's route and stop ids beside the corridor's line).
  const sourceOf = new Map(); // route_id → source
  const routeById = new Map();
  const caltrainRoutes = [];
  for (const r of await table(zip, "routes.txt")) {
    routeById.set(r.route_id, r);
    const agency = agencyOf(r);
    if (CALTRAIN.operators.includes(agency) && r.route_type === "2") caltrainRoutes.push(r.route_id);
    const src = SOURCES.find((s) => s.operators.includes(agency) && s.routeTypes.includes(r.route_type) && (!s.shortNames || s.shortNames.includes(r.route_short_name))
      && !s.skip?.test(r.route_short_name || r.route_long_name || ""));
    if (src) sourceOf.set(r.route_id, src);
  }
  const days = { weekday: await servicesOn(zip, weekday), saturday: await servicesOn(zip, saturday), sunday: await servicesOn(zip, sunday) };

  const trips = new Map();
  const caltrainSet = new Set(caltrainRoutes);
  for await (const t of rows(zip, "trips.txt")) {
    if (sourceOf.has(t.route_id) || caltrainSet.has(t.route_id)) trips.set(t.trip_id, { id: t.trip_id, route: t.route_id, service: t.service_id, direction_id: t.direction_id ?? "", shape: t.shape_id || "", stops: [] });
  }
  // A stop where nobody may board or alight (a yard, a pocket track) is not a stop riders see.
  for await (const st of rows(zip, "stop_times.txt")) {
    const t = trips.get(st.trip_id);
    if (t && !(st.pickup_type === "1" && st.drop_off_type === "1")) t.stops.push([+st.stop_sequence, st.stop_id, st.departure_time || st.arrival_time || ""]);
  }
  for (const t of trips.values()) t.stops.sort((a, b) => a[0] - b[0]);

  const wantedShapes = new Set([...trips.values()].filter((t) => t.shape && sourceOf.has(t.route)).map((t) => t.shape));
  const shapes = new Map();
  if (zip.has("shapes.txt")) {
    for await (const p of rows(zip, "shapes.txt")) {
      if (!wantedShapes.has(p.shape_id)) continue;
      (shapes.get(p.shape_id) ?? shapes.set(p.shape_id, []).get(p.shape_id)).push([+p.shape_pt_sequence, +p.shape_pt_lon, +p.shape_pt_lat]);
    }
  }
  const shapeLength = new Map();
  for (const [id, pts] of shapes) {
    pts.sort((a, b) => a[0] - b[0]);
    const coords = pts.map(([, lon, lat]) => [lon, lat]);
    shapes.set(id, coords);
    shapeLength.set(id, lengthOf(coords));
  }
  const stopById = new Map((await table(zip, "stops.txt")).map((s) => [s.stop_id, s]));
  const stopAt = (id) => {
    const s = stopById.get(id);
    return s ? [+s.stop_lon, +s.stop_lat] : null;
  };

  const systems = [];
  const timetableTrips = [];
  const notes = [];
  for (const src of SOURCES) {
    const sysTrips = [...trips.values()].filter((t) => sourceOf.get(t.route) === src);
    // Which way trips pass each stop (direction 0, 1 or both), so a stop and its opposite platform can be told from neighbours.
    const dirsOf = new Map();
    for (const t of sysTrips) for (const [, id] of t.stops) (dirsOf.get(id) ?? dirsOf.set(id, new Set()).get(id)).add(t.direction_id === "1" ? 1 : 0);
    const stations = stationsOf(src.system, new Set(sysTrips.flatMap((t) => t.stops.map((s) => s[1]))), stopById, bbox, dirsOf);
    if (src.system === "bart" && bartIds) {
      for (const st of stations) st.stopIds = [...new Set([...st.stopIds, ...st.stopIds.flatMap((id) => bartIds.get(id) ?? [])])].sort(byCode);
    }
    const stationOf = new Map();
    for (const st of stations) for (const id of st.stopIds) stationOf.set(id, st.id);
    // Weekday trips calling at each station (a trip counted once however often it passes), for rank's busiest third.
    const weekdayTrips = new Map(stations.map((st) => [st.id, 0]));
    for (const t of sysTrips) {
      if (!days.weekday.has(t.service)) continue;
      for (const id of new Set(t.stops.map((s) => stationOf.get(s[1])).filter(Boolean))) weekdayTrips.set(id, weekdayTrips.get(id) + 1);
    }

    // Lines: one per route, or per colour (BART publishes a route per direction).
    const groups = new Map();
    for (const [id, s] of sourceOf) {
      if (s !== src) continue;
      const r = routeById.get(id);
      const key = src.groupBy === "color" && r.route_color ? `color:${r.route_color.toLowerCase()}` : `route:${id}`;
      (groups.get(key) ?? groups.set(key, []).get(key)).push(r);
    }
    const lines = [];
    const lineOfRoute = new Map();
    for (const routes of [...groups.values()]) {
      routes.sort((a, b) => byCode(a.route_id, b.route_id));
      const ids = new Set(routes.map((r) => r.route_id));
      const mine = sysTrips.filter((t) => ids.has(t.route) && t.stops.length >= 2);
      if (!mine.length) continue;
      const onWeekday = mine.filter((t) => days.weekday.has(t.service));
      const pool = [onWeekday.filter(isDir0), onWeekday, mine.filter(isDir0), mine].find((p) => p.length);
      const lengthOfTrip = (t) => (shapes.get(t.shape)?.length >= 2 ? shapeLength.get(t.shape) : lengthOf(t.stops.map((s) => stopAt(s[1])).filter(Boolean)));
      const trip = pool.map((t) => [t, lengthOfTrip(t)]).sort((a, b) => b[1] - a[1] || b[0].stops.length - a[0].stops.length || byCode(a[0].id, b[0].id))[0][0];

      const tripStops = [];
      for (const [, stopId] of trip.stops) {
        const station = stationOf.get(stopId), p = stopAt(stopId);
        if (station && p && station !== tripStops.at(-1)?.station) tripStops.push({ station, at: p });
      }
      const hasShape = shapes.get(trip.shape)?.length >= 2;
      const shape = hasShape ? drawn(shapes.get(trip.shape), bbox, proj) : dedupe(tripStops.map((s) => at5(s.at)));
      if (shape.length < 2 || tripStops.length < 2) continue;
      const place = placer(shape, proj);
      const lengthM = Math.round(lengthOf(shape));
      const stops = tripStops.map((s) => ({ station: s.station, alongM: Math.min(lengthM, Math.round(place(s.at))) }));

      const name = lineName(routes, src.groupBy, src.name === "long");
      const color = routes.find((r) => /^[0-9a-f]{6}$/i.test(r.route_color ?? ""))?.route_color;
      if (!color) notes.push(`${src.system}: ${name} publishes no route_color; drawn in its system's colour`);
      lines.push({ name, slug: slug(lineName(routes, src.groupBy, false)), color: color ? `#${color.toLowerCase()}` : NO_COLOUR, routeIds: routes.map((r) => r.route_id), shape, lengthM, stops, key: routes[0].route_id });
    }
    // Ids from short names; where two lines share one, the route id tells them apart.
    const named = new Map();
    for (const l of lines) named.set(l.slug, (named.get(l.slug) ?? 0) + 1);
    for (const l of lines) {
      l.id = `${src.system}:${named.get(l.slug) > 1 ? slug(unprefix(l.key)) : l.slug}`;
      for (const r of l.routeIds) lineOfRoute.set(r, l.id);
    }
    const out = lines.map(({ id, name, color, routeIds, shape, lengthM, stops }) => ({ id, name, color, routeIds, shape, lengthM, stops })).sort((a, b) => byCode(a.id, b.id));
    systems.push({ id: src.system, operators: src.operators, lines: out, stations, trips: weekdayTrips });

    if (!src.timetable) continue;
    for (const t of sysTrips) {
      const line = lineOfRoute.get(t.route);
      const on = ["weekday", "saturday", "sunday"].filter((d) => days[d].has(t.service));
      if (!line || !on.length) continue;
      const stops = [];
      for (const [, stopId, time] of t.stops) {
        const station = stationOf.get(stopId);
        if (station && time && station !== stops.at(-1)?.[0]) stops.push([station, hhmm(time)]);
      }
      if (stops.length >= 2) timetableTrips.push({ id: t.id, system: src.system, line, days: on, stops });
    }
  }

  // Caltrain: the corridor's line and stations, with the feed's route and stop ids for the live service to match.
  const ctLine = simplify(dedupe(caltrain.line.map(at5)), SIMPLIFY_METRES, proj);
  const ctPlace = placer(ctLine, proj);
  const ctLength = Math.round(lengthOf(ctLine));
  const ctStops = new Map(caltrain.stations.map((s) => [s.id, new Set()]));
  const ctServed = new Set([...trips.values()].filter((t) => caltrainSet.has(t.route)).flatMap((t) => t.stops.map((s) => s[1])));
  for (const id of ctServed) {
    const chain = [];
    for (let s = stopById.get(id), i = 0; s && i < 4; s = stopById.get(s.parent_station), i++) chain.push(s);
    if (!chain.length) continue;
    const root = chain.at(-1);
    const near = caltrain.stations
      .map((st) => [st.id, distance(st.at, [+root.stop_lon, +root.stop_lat])])
      .filter(([, d]) => d < SAME_STATION_METRES)
      .sort((a, b) => a[1] - b[1] || byCode(a[0], b[0]))[0];
    if (near) for (const s of chain) ctStops.get(near[0]).add(s.stop_id);
  }
  systems.unshift({
    id: "caltrain",
    operators: CALTRAIN.operators,
    lines: [{
      id: "caltrain", name: "Caltrain", color: CALTRAIN.color, routeIds: [...caltrainRoutes].sort(byCode), shape: ctLine, lengthM: ctLength,
      stops: caltrain.stations.map((s) => ({ station: s.id, alongM: Math.min(ctLength, Math.round(ctPlace(s.at))) })),
    }],
    stations: caltrain.stations.map((s) => {
      const [lon, lat] = at5(s.at);
      return { id: s.id, name: s.name, lon, lat, stopIds: [...ctStops.get(s.id)].sort(byCode), express: Boolean(s.express) };
    }).sort((a, b) => byCode(a.id, b.id)),
  });

  // Interchanges: every other system with a station within INTERCHANGE_METRES, then the hand-kept exceptions.
  const interchanges = {};
  for (const st of [...caltrain.stations].sort((a, b) => byCode(a.id, b.id))) {
    const set = new Set(systems.filter((s) => s.id !== "caltrain" && s.stations.some((x) => distance(st.at, [x.lon, x.lat]) <= INTERCHANGE_METRES)).map((s) => s.id));
    for (const s of overrides.add?.[st.id] ?? []) set.add(s);
    for (const s of overrides.remove?.[st.id] ?? []) set.delete(s);
    if (set.size) interchanges[st.id] = SYSTEM_ORDER.filter((s) => set.has(s));
  }

  const rankOf = ranks(systems, interchanges);
  for (const sys of systems) {
    sys.stations = sys.stations.map(({ id, name, lon, lat, stopIds }) => ({ id, name, lon, lat, rank: rankOf.get(id), stopIds }));
    delete sys.trips;
  }

  const about = { feed: "RG", version, built, weekday, saturday };
  timetableTrips.sort((a, b) => byCode(a.line, b.line) || byCode(a.stops[0][1], b.stops[0][1]) || byCode(a.id, b.id));
  return {
    network: { about, systems: SYSTEM_ORDER.map((id) => systems.find((s) => s.id === id)), interchanges },
    timetables: { about, trips: timetableTrips },
    notes,
  };
}

/**
 * The pairs of stations that say a built system no longer joins a stop's two platforms (#225), or none. The network
 * doesn't carry the directions `stationsOf` joins by, but a line's stops are one trip's, one way: a platform left
 * apart is on no line, within OPPOSITE_PLATFORM_METRES of one that is. A stop only a short run serves can look the
 * same and rightly stay apart, so up to SPLIT_PAIRS_ALLOWED pairs pass; the build's tests hold the rule stop by stop.
 */
export function splitPlatforms({ stations, lines }) {
  const on = new Set(lines.flatMap((l) => l.stops.map((x) => x.station)));
  const pairs = stations.flatMap((a, i) => stations.slice(i + 1)
    .filter((b) => on.has(a.id) !== on.has(b.id) && distance([a.lon, a.lat], [b.lon, b.lat]) < OPPOSITE_PLATFORM_METRES)
    .map((b) => [a.id, b.id]));
  return pairs.length > SPLIT_PAIRS_ALLOWED ? pairs : [];
}

/** BART and VTA stations in the place-search shape (`{ about, stops: [{ id, name, agency, lat, lon }] }`), inside `bbox`. */
export function searchStops(network, bbox) {
  const sources = [];
  const stops = [];
  for (const [agency, name] of [["bart", "BART"], ["vta", "VTA light rail"]]) {
    const system = network.systems.find((s) => s.id === agency);
    const mine = (system?.stations ?? []).filter((s) => inside(bbox, [s.lon, s.lat])).map((s) => ({ id: s.id, name: s.name, agency, lat: s.lat, lon: s.lon }));
    sources.push({ agency, name, operator: system?.operators.join(",") ?? "", feed: network.about.feed, version: network.about.version, stations: mine.length });
    stops.push(...mine);
  }
  stops.sort((a, b) => byCode(a.agency, b.agency) || byCode(a.name, b.name) || byCode(a.id, b.id));
  return { about: { bbox, sources }, stops };
}
