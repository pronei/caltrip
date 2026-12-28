// lib/network.mjs against a small invented regional feed (test/fixture-zip.mjs): no network, no key.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { distance } from "../lib/geo.mjs";
import { openZip } from "../lib/gtfs.mjs";
import { bartPlatformIds, partings, ranks, readNetwork, searchStops, SPLIT_PAIRS_ALLOWED, splitPlatforms } from "../lib/network.mjs";
import { BAY_BBOX, BBOX } from "../lib/paths.mjs";
import { regional, zip as makeZip } from "./fixture-zip.mjs";

// Five invented Caltrain stations; Millbrae is 60 m north of the fixture's BART parent station; Hillsdale is an Express stop.
const at = { "san-francisco": [-122.3942, 37.7766], millbrae: [-122.4, 37.60054], belmont: [-122.2766, 37.5203], hillsdale: [-122.2975, 37.5375], "palo-alto": [-122.1649, 37.4436] };
const ids = Object.keys(at);
const express = new Set(["san-francisco", "millbrae", "hillsdale", "palo-alto"]);
const caltrain = {
  line: ids.map((id) => at[id]),
  stations: ids.map((id, i) => ({ id, name: id, at: at[id], measure: ids.slice(0, i).reduce((m, x, j) => m + distance(at[x], at[ids[j + 1]]), 0), express: express.has(id) })),
};
const opts = { caltrain, weekday: "20261125", saturday: "20261128", sunday: "20261129", built: "2026-11-24T00:00:00Z", bbox: BAY_BBOX };

let dir, zip, shuffledZip;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "caltrip-network-"));
  writeFileSync(join(dir, "rg.zip"), regional());
  writeFileSync(join(dir, "rg-reversed.zip"), regional({ reverse: true }));
  zip = await openZip(join(dir, "rg.zip"));
  shuffledZip = await openZip(join(dir, "rg-reversed.zip"));
});
after(async () => {
  await zip.close();
  await shuffledZip.close();
  rmSync(dir, { recursive: true, force: true });
});

test("BART's two directions are one line per colour, with stops in order", async () => {
  const { network } = await readNetwork(zip, opts);
  const bart = network.systems.find((s) => s.id === "bart");
  assert.deepEqual(bart.lines.map((l) => [l.id, l.name, l.color, l.routeIds]), [["bart:red", "Red", "#ff0000", ["BA:Red-N", "BA:Red-S"]]]);
  const along = bart.lines[0].stops.map((s) => s.alongM);
  assert.deepEqual(along, [...along].sort((a, b) => a - b));
  assert.ok(Math.abs(bart.lines[0].lengthM - 5660) < 60); // the fixture's diagonal
});
test("a route that publishes no colour leaves its line's empty, for the map to draw in its system's", async () => {
  const { network, notes } = await readNetwork(zip, opts);
  const ferry = network.systems.find((s) => s.id === "ferry");
  assert.deepEqual(ferry.lines.map((l) => [l.id, l.color]), [["ferry:lssf", ""]]);
  assert.ok(notes.includes("ferry: Larkspur Ferry publishes no route_color; drawn in its system's colour"), notes.join("\n"));
});
test("a shape that doubles back keeps travel order", async () => {
  const n = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "muni").lines[0];
  assert.deepEqual(n.stops.map((s) => s.station), ["muni:a", "muni:b", "muni:c"]);
  assert.ok(n.stops[2].alongM > n.stops[1].alongM && n.stops[1].alongM > 900);
});
test("a route with no shape is drawn stop to stop, and one with no weekday trips is still built", async () => {
  const ferry = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "ferry");
  assert.equal(ferry.lines.length, 1);
  assert.equal(ferry.lines[0].shape.length, ferry.lines[0].stops.length);
});
test("a missing operator is an empty system, and buses are ignored", async () => {
  const { network } = await readNetwork(zip, opts);
  assert.deepEqual(network.systems.find((s) => s.id === "vta").lines, []);
  assert.equal(network.systems.flatMap((s) => s.lines).some((l) => l.routeIds.includes("SF:22")), false);
});
test("a platform's stop_id leads to its station, and ids don't depend on row order", async () => {
  const a = (await readNetwork(zip, opts)).network, b = (await readNetwork(shuffledZip, opts)).network;
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(a.systems.find((s) => s.id === "bart").stations[0].stopIds.includes("BA:MLBR-1"));
});
test("BART's own platform ids join the regional ones; parents, entrances and codeless rows add nothing (#189)", async () => {
  const stops = [
    "stop_id,stop_code,stop_name,location_type,parent_station",
    "MLBR,,Millbrae,1,", // a parent
    "MLBR-1,BA:MLBR-1,Millbrae,0,MLBR",
    "MLBR-2,BA:MLBR-2,Millbrae,0,MLBR",
    "MLBR-E,BA:MLBR-E,Millbrae entrance,2,MLBR", // an entrance
    "WARM-1,,Warm Springs,0,WARM", // no code
    "SBRN-1,BA:SBRN,San Bruno,0,",
  ].join("\n");
  const bartPath = join(dir, "bart.zip");
  writeFileSync(bartPath, makeZip({ "stops.txt": `${stops}\n` }));
  const bartZip = await openZip(bartPath);
  const bartIds = await bartPlatformIds(bartZip);
  await bartZip.close();
  assert.deepEqual([...bartIds], [["BA:MLBR-1", ["MLBR-1"]], ["BA:MLBR-2", ["MLBR-2"]], ["BA:SBRN", ["SBRN-1"]]]);
  const bart = (opts2) => readNetwork(zip, opts2).then((r) => r.network.systems.find((s) => s.id === "bart"));
  const without = await bart(opts), withIds = await bart({ ...opts, bartIds });
  const ids = (sys, id) => sys.stations.find((s) => s.id === id).stopIds;
  assert.deepEqual(ids(withIds, "bart:mlbr"), [...ids(without, "bart:mlbr"), "MLBR-1", "MLBR-2"].sort());
  assert.deepEqual(ids(withIds, "bart:sbrn"), [...ids(without, "bart:sbrn"), "SBRN-1"].sort());
  assert.deepEqual(ids(withIds, "bart:ssan"), ids(without, "bart:ssan"), "no BART platform names it");
  // The same bytes from either order, and the regional ids stay.
  assert.ok(ids(withIds, "bart:mlbr").includes("BA:MLBR-1"));
  assert.equal(JSON.stringify(await bart({ ...opts, bartIds })), JSON.stringify(withIds));
});
test("a stop's two platforms are one station whatever they are called; neighbouring stops stay two (#225)", async () => {
  const csv = (rows) => `${rows.join("\n")}\n`;
  const lat = 37.76, lon = (m) => (-122.5 + m / 88000).toFixed(6); // metres east of the first stop, near enough
  const stops = [
    ["SF:V1", "Metro Van Ness Station", lat, lon(0)],
    ["SF:V2", "Van Ness Station Outbound", (lat + 0.00012).toFixed(6), lon(0)], // 13 m away, the other way: one station
    ["SF:J1", "Judah St & 15th Ave", lat, lon(1000)],
    ["SF:J2", "Judah St & 16th Ave", lat, lon(1075)], // 75 m on, the other way: a neighbour, not a twin
    ["SF:K1", "King St & 4th St", lat, lon(2000)],
    ["SF:K2", "4th St & King St", (lat + 0.0009).toFixed(6), lon(2000)], // 100 m away, the same junction named the other way round
    ["SF:W1", "Far Stop", lat, lon(3000)],
    ["SF:W2", "Another Name", (lat + 0.0009).toFixed(6), lon(3000)], // 100 m away, other direction, other streets: two stations
    ["SF:X1", "Along St & 1st Ave", lat, lon(4000)],
    ["SF:X2", "Along St & 2nd Ave", lat, lon(4030)], // 30 m on but the same way: two stations
    ["SF:C1", "Church St & 18th St", lat, lon(5000)],
    ["SF:C2", "Right Of Way/18th St", (lat + 0.00034).toFixed(6), lon(5000)], // 38 m away, the other way, named nothing alike: one station
  ].map(([id, name, la, lo]) => `${id},"${name}",${la},${lo},0,`);
  const trip = (id, dir, ids) => ids.map((st, i) => `${id},${i + 1},${st},08:${String(i).padStart(2, "0")}:00,08:${String(i).padStart(2, "0")}:00,0,0`);
  const z = makeZip({
    "routes.txt": csv(["route_id,agency_id,route_short_name,route_long_name,route_type,route_color", "SF:N,SF,N,Judah,0,005B95"]),
    "calendar.txt": csv(["service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date", "wk,1,1,1,1,1,1,1,20261101,20270131"]),
    "trips.txt": csv(["route_id,service_id,trip_id,direction_id,shape_id", "SF:N,wk,out,0,", "SF:N,wk,back,1,"]),
    "stop_times.txt": csv(["trip_id,stop_sequence,stop_id,arrival_time,departure_time,pickup_type,drop_off_type", ...trip("out", 0, ["SF:V1", "SF:J1", "SF:K1", "SF:W1", "SF:X1", "SF:X2", "SF:C1"]), ...trip("back", 1, ["SF:C2", "SF:W2", "SF:K2", "SF:J2", "SF:V2"])]),
    "stops.txt": csv(["stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", ...stops]),
  });
  const path = join(dir, "muni-only.zip");
  writeFileSync(path, z);
  const only = await openZip(path);
  const muni = (await readNetwork(only, opts)).network.systems.find((s) => s.id === "muni");
  await only.close();
  assert.deepEqual(muni.stations.map((st) => [st.name, st.stopIds]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [
    ["Another Name", ["SF:W2"]],
    ["Along St & 1st Ave", ["SF:X1"]],
    ["Along St & 2nd Ave", ["SF:X2"]],
    ["Church St & 18th St", ["SF:C1", "SF:C2"]],
    ["Far Stop", ["SF:W1"]],
    ["Judah St & 15th Ave", ["SF:J1"]],
    ["Judah St & 16th Ave", ["SF:J2"]],
    ["King St & 4th St", ["SF:K1", "SF:K2"]],
    ["Van Ness Station", ["SF:V1", "SF:V2"]], // "Metro " and " Outbound" are not part of the name
  ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
});
test("the committed network's check finds a build that stopped joining platforms, and passes the neighbours the build keeps apart", () => {
  const at = (id, metres, north = 0) => ({ id, lat: 37.76 + north / 111195, lon: -122.5 + metres / 88000 });
  const system = (stations, ...lines) => ({ stations, lines: lines.map((ids) => ({ stops: ids.map((station) => ({ station })) })) });
  // Two stops 30 m apart that one trip calls at, or that two lines call at: the same way, as far as the file can say.
  const near = [at("x1", 0), at("x2", 30)];
  assert.deepEqual(splitPlatforms(system(near, ["x1", "x2"])), []);
  assert.deepEqual(splitPlatforms(system(near, ["x1"], ["x2"])), []);
  // A stop only a short run serves, beside one on the line: could be the same way, so a few of these prove nothing.
  assert.deepEqual(splitPlatforms(system(near, ["x1"])), []);
  // Every stop's far platform listed beside it and on no line, as the network was before #225.
  const street = (n) => Array.from({ length: n }, (_, i) => [at(`out${i}`, i * 300), at(`back${i}`, i * 300, 15)]);
  const split = (n) => splitPlatforms(system(street(n).flat(), street(n).map(([out]) => out.id)));
  assert.deepEqual(split(SPLIT_PAIRS_ALLOWED), []);
  assert.equal(split(SPLIT_PAIRS_ALLOWED + 1).length, SPLIT_PAIRS_ALLOWED + 1);
  assert.deepEqual(split(SPLIT_PAIRS_ALLOWED + 1)[0], ["out0", "back0"]);
});
test("platforms of one name within 250 m are one station", async () => {
  const muni = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "muni");
  assert.deepEqual(muni.stations.find((s) => s.id === "muni:a").stopIds, ["SF:A", "SF:A1"]);
});
test("stops 4 m apart named with and without \"Station\" are one station", async () => {
  const rail = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "rail");
  assert.deepEqual(rail.stations.find((s) => s.id === "rail:r3")?.stopIds, ["AM:R3", "CE:R3"]);
  assert.equal(rail.stations.length, 6);
});
test("Caltrain is the corridor's line, with the feed's own ids beside it", async () => {
  const ct = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "caltrain");
  assert.deepEqual(ct.lines.map((l) => [l.id, l.color, l.routeIds]), [["caltrain", "#15171c", ["CT:L1"]]]);
  assert.deepEqual(ct.lines[0].stops.map((s) => s.station), ids);
  assert.deepEqual(ct.stations.find((s) => s.id === "millbrae").stopIds, ["CT:70011"]);
});
test("interchanges: within 450 m, then the overrides", async () => {
  assert.deepEqual((await readNetwork(zip, opts)).network.interchanges, { millbrae: ["bart"] });
  const o = { add: { "palo-alto": ["rail"] }, remove: { millbrae: ["bart"] } };
  assert.deepEqual((await readNetwork(zip, { ...opts, overrides: o })).network.interchanges, { "palo-alto": ["rail"] });
});
test("timetables only for ferries and regional rail", async () => {
  const { timetables } = await readNetwork(zip, opts);
  assert.deepEqual([...new Set(timetables.trips.map((t) => t.system))], ["ferry", "rail"]);
  assert.deepEqual(timetables.trips[0].days, ["saturday"]);
  assert.deepEqual(timetables.trips[0].stops.map(([, time]) => time), ["09:00", "24:30"]);
});
test("search stops are BART's and VTA's, in the shape place search reads", async () => {
  const { stops } = searchStops((await readNetwork(zip, opts)).network, BBOX);
  assert.deepEqual(Object.keys(stops[0]).sort(), ["agency", "id", "lat", "lon", "name"]);
  assert.ok(stops.every((s) => s.agency === "bart" || s.agency === "vta"));
});
test("every coordinate is rounded to 5 decimals", async () => {
  const { network } = await readNetwork(zip, opts);
  const r = (n) => Math.round(n * 1e5) / 1e5 === n;
  for (const s of network.systems) {
    for (const st of s.stations) assert.ok(r(st.lon) && r(st.lat), st.id);
    for (const l of s.lines) assert.ok(l.shape.every(([x, y]) => r(x) && r(y)) && Number.isInteger(l.lengthM), l.id);
  }
});

// The CLI on the same fixture: three files, and a second run writes the same bytes.
test("the CLI writes the network, its timetables and the search stops, the same bytes twice", async () => {
  const { spawnSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const script = new URL("../build-network.mjs", import.meta.url).pathname;
  writeFileSync(join(dir, "bart.zip"), makeZip({ "stops.txt": "stop_id,stop_code,stop_name,location_type,parent_station\nMLBR-1,BA:MLBR-1,Millbrae,0,MLBR\n" }));
  const run = (out) => spawnSync("node", [script, `--gtfs-rg=${join(dir, "rg.zip")}`, `--gtfs-bart=${join(dir, "bart.zip")}`, `--out=${out}`, "--today=2026-11-24"], { encoding: "utf8", env: { ...process.env, TRANSIT_511_API_KEY: "" } });
  const [a, b] = [join(dir, "a"), join(dir, "b")];
  for (const out of [a, b]) {
    const r = run(out);
    assert.equal(r.status, 0, r.stderr);
  }
  for (const f of ["network.json", "network-timetables.json", "stops.json"]) {
    const text = readFileSync(join(a, f), "utf8");
    assert.ok(JSON.parse(text), f);
    assert.equal(text, readFileSync(join(b, f), "utf8"), `${f} differs between runs`);
  }
  const n = JSON.parse(readFileSync(join(a, "network.json"), "utf8"));
  assert.deepEqual([n.about.weekday, n.about.saturday], ["20261125", "20261128"]);
  assert.ok(n.systems.find((s) => s.id === "bart").stations.some((st) => st.stopIds.includes("MLBR-1")), "BART's own ids are in the file");
});

test("a feed with no feed_info.txt is versioned by its calendar's span", async () => {
  const { zip: make } = await import("./fixture-zip.mjs");
  // The fixture without feed_info.txt: rebuild it from its own entries.
  const entries = {};
  for (const name of ["agency.txt", "calendar.txt", "routes.txt", "shapes.txt", "stops.txt", "trips.txt", "stop_times.txt"]) {
    let text = "";
    for await (const chunk of await zip.stream(name)) text += chunk;
    entries[name] = text;
  }
  writeFileSync(join(dir, "no-info.zip"), make(entries));
  const z = await openZip(join(dir, "no-info.zip"));
  try {
    assert.equal((await readNetwork(z, opts)).network.about.version, "20261101–20270131");
  } finally {
    await z.close();
  }
});

test("a stop nobody may board or alight at is left out, and VTA's event services are not lines", async () => {
  const { network } = await readNetwork(zip, opts);
  const bart = network.systems.find((s) => s.id === "bart");
  assert.equal(bart.stations.some((s) => s.stopIds.includes("BA:YARD")), false);
  assert.deepEqual(bart.lines[0].stops.map((s) => s.station), ["bart:mlbr", "bart:sbrn", "bart:ssan"]);
  assert.deepEqual(network.systems.find((s) => s.id === "vta").lines, []);
});
test("ferries are named in words, with ids from their codes", async () => {
  const ferry = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "ferry");
  assert.deepEqual(ferry.lines.map((l) => [l.id, l.name]), [["ferry:lssf", "Larkspur Ferry"]]);
});

// Rank (docs/data/network.md › Rank), on the fixture feed.
const rankIn = (network) => Object.fromEntries(network.systems.flatMap((s) => s.stations.map((x) => [x.id, x.rank])));
test("rank 0: a place to change, a line's first or last stop, and where two lines part", async () => {
  const r = rankIn((await readNetwork(zip, opts)).network);
  assert.equal(r.millbrae, 0, "Caltrain's Millbrae changes to BART");
  assert.equal(r["bart:mlbr"], 0, "BART's Millbrae is within 450 m of Caltrain's");
  assert.equal(r["san-francisco"], 0, "Caltrain's first stop");
  assert.equal(r["palo-alto"], 0, "Caltrain's last stop, Express or not");
  assert.equal(r["bart:ssan"], 0, "the Red line's other end");
  assert.equal(r["rail:r3"], 0, "ACE and the Capitol Corridor part at the fork");
  assert.equal(r["rail:r1"], 0, "both lines' first stop");
});
test("rank 1: a Caltrain Express stop; elsewhere two lines, or the busiest third", async () => {
  const r = rankIn((await readNetwork(zip, opts)).network);
  assert.equal(r.hillsdale, 1, "Express");
  assert.equal(r["rail:r2"], 1, "on two lines, one trip each");
  assert.equal(r["muni:b"], 1, "one line, but three of its stops' seven weekday calls");
});
test("rank 2: a quiet stop on one line", async () => {
  const r = rankIn((await readNetwork(zip, opts)).network);
  assert.equal(r.belmont, 2);
  assert.equal(r["bart:sbrn"], 2);
  assert.equal(r["rail:r5"], 2);
});
test("every station has a rank, and a rebuild from the rows in reverse gives each the same one", async () => {
  const a = (await readNetwork(zip, opts)).network, b = (await readNetwork(shuffledZip, opts)).network;
  for (const s of a.systems) for (const x of s.stations) assert.ok([0, 1, 2].includes(x.rank), x.id);
  assert.deepEqual(rankIn(a), rankIn(b));
  assert.deepEqual(Object.keys(a.systems[1].stations[0]), ["id", "name", "lon", "lat", "rank", "stopIds"]);
});
test("an override that removes an interchange takes its rank 0 from both sides; one that adds it gives it to the nearest", async () => {
  const removed = rankIn((await readNetwork(zip, { ...opts, overrides: { add: {}, remove: { millbrae: ["bart"] } } })).network);
  assert.equal(removed.millbrae, 1, "no longer a change, still Express");
  assert.equal(removed["bart:mlbr"], 0, "still the Red line's end");
  const added = rankIn((await readNetwork(zip, { ...opts, overrides: { add: { belmont: ["rail"] }, remove: {} } })).network);
  assert.equal(added.belmont, 0);
  assert.equal(added["rail:r5"], 0, "the nearest regional-rail station to Belmont, rank 2 without it");
});

// The rule on its own, with stations and lines in any order.
const st = (id, lon, lat, extra = {}) => ({ id, name: id, lon, lat, stopIds: [id], ...extra });
const line = (...stations) => ({ stops: stations.map((station, i) => ({ station, alongM: i * 1000 })) });
const sample = () => [
  { id: "caltrain", lines: [line("ct:a", "ct:x", "ct:b")], stations: [st("ct:a", -122.4, 37.7, { express: true }), st("ct:x", -122.3, 37.6, { express: true }), st("ct:b", -122.2, 37.5)], trips: new Map() },
  {
    id: "bart",
    // Two lines on a trunk p–q–r that part at r for s and t; u is a stop one of them skips; v is 300 m from a Muni stop.
    lines: [line("b:p", "b:u", "b:q", "b:r", "b:s"), line("b:p", "b:q", "b:r", "b:t", "b:v")],
    stations: [st("b:p", -122.0, 37.0), st("b:u", -122.0, 37.05), st("b:q", -122.0, 37.1), st("b:r", -122.0, 37.2), st("b:s", -121.9, 37.3), st("b:t", -122.1, 37.3), st("b:v", -122.1, 37.4)],
    trips: new Map([["b:p", 20], ["b:u", 10], ["b:q", 20], ["b:r", 20], ["b:s", 10], ["b:t", 10], ["b:v", 10]]),
  },
  { id: "muni", lines: [line("m:1", "m:2", "m:3", "m:4")], stations: [st("m:1", -122.6, 37.9), st("m:2", -122.1, 37.4027), st("m:3", -122.62, 37.92), st("m:4", -122.64, 37.94)], trips: new Map([["m:1", 5], ["m:2", 5], ["m:3", 9], ["m:4", 5]]) },
];
test("ranks: interchange, terminus, junction 0; Express, two lines, busiest third 1; the rest 2", () => {
  const r = Object.fromEntries(ranks(sample(), { "ct:x": ["bart"] }));
  assert.deepEqual(r, {
    "ct:a": 0, "ct:x": 0, "ct:b": 0, // first stop, a change, last stop
    "b:p": 0, "b:r": 0, "b:s": 0, "b:v": 0, // the shared first stop; where the lines part; the two other ends (v is also near Muni's m:2)
    "b:q": 1, "b:u": 2, "b:t": 2, // q on both lines; u on one, skipped by the other; t on one; neither among the busiest
    "m:1": 0, "m:2": 0, "m:4": 0, "m:3": 1, // m:3 on one line but the busiest (one station of four)
  });
});
test("ranks don't depend on the order of stations, lines or systems", () => {
  const a = Object.fromEntries(ranks(sample(), { "ct:x": ["bart"] }));
  const flipped = sample().reverse().map((s) => ({ ...s, lines: [...s.lines].reverse(), stations: [...s.stations].reverse() }));
  assert.deepEqual(Object.fromEntries([...ranks(flipped, { "ct:x": ["bart"] })].sort()), Object.fromEntries(Object.entries(a).sort()));
});
test("partings: a skipped stop doesn't end a shared stretch; lines that rejoin part twice; a crossing is one", () => {
  assert.deepEqual([...partings([line("a", "b", "c", "d"), line("a", "b", "d")])].sort(), ["a", "d"]);
  assert.deepEqual([...partings([line("a", "b", "x", "c", "d"), line("a", "b", "y", "c", "d")])].sort(), ["a", "b", "c", "d"]);
  assert.deepEqual([...partings([line("n", "x", "s"), line("w", "x", "e")])], ["x"]);
  assert.deepEqual([...partings([line("a", "b", "c"), line("c", "b", "a")])].sort(), ["a", "c"], "the same track the other way round");
});
