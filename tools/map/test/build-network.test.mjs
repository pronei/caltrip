// lib/network.mjs against a small invented regional feed (test/fixture-zip.mjs): no network, no key.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { distance } from "../lib/geo.mjs";
import { openZip } from "../lib/gtfs.mjs";
import { readNetwork, searchStops } from "../lib/network.mjs";
import { BAY_BBOX, BBOX } from "../lib/paths.mjs";
import { regional } from "./fixture-zip.mjs";

// Three invented Caltrain stations; Millbrae is 60 m north of the fixture's BART parent station.
const at = { "san-francisco": [-122.3942, 37.7766], millbrae: [-122.4, 37.60054], "palo-alto": [-122.1649, 37.4436] };
const ids = Object.keys(at);
const caltrain = {
  line: ids.map((id) => at[id]),
  stations: ids.map((id, i) => ({ id, name: id, at: at[id], measure: ids.slice(0, i).reduce((m, x, j) => m + distance(at[x], at[ids[j + 1]]), 0) })),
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
test("platforms of one name within 250 m are one station", async () => {
  const muni = (await readNetwork(zip, opts)).network.systems.find((s) => s.id === "muni");
  assert.deepEqual(muni.stations.find((s) => s.id === "muni:a").stopIds, ["SF:A", "SF:A1"]);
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
  assert.deepEqual([...new Set(timetables.trips.map((t) => t.system))], ["ferry"]);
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
  const run = (out) => spawnSync("node", [script, `--gtfs-rg=${join(dir, "rg.zip")}`, `--out=${out}`, "--today=2026-11-24"], { encoding: "utf8", env: { ...process.env, TRANSIT_511_API_KEY: "" } });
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
