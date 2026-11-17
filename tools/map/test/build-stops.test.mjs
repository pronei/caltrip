// build-stops.mjs against small fixture feeds: `node --test test/`. Every run passes both --gtfs-ba and --gtfs-sc, so the
// builder never reads a key or touches the network (lib/gtfs.mjs would use TRANSIT_511_API_KEY or apps/web/.env otherwise).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { bart, vta, zip } from "./fixture-zip.mjs";

const script = new URL("../build-stops.mjs", import.meta.url).pathname;
let dir;
before(() => {
  dir = mkdtempSync(join(tmpdir(), "caltrip-stops-"));
  writeFileSync(join(dir, "ba.zip"), bart());
  writeFileSync(join(dir, "sc.zip"), vta());
});
after(() => rmSync(dir, { recursive: true, force: true }));

const run = (out, ba = join(dir, "ba.zip"), sc = join(dir, "sc.zip")) =>
  spawnSync("node", [script, `--gtfs-ba=${ba}`, `--gtfs-sc=${sc}`, `--out=${out}`], { encoding: "utf8", env: { ...process.env, TRANSIT_511_API_KEY: "" } });

describe("build-stops", () => {
  it("writes station-level rail stops for both agencies from the feeds alone", () => {
    const out = join(dir, "stops.json");
    const r = run(out);
    assert.equal(r.status, 0, r.stderr);
    const doc = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(doc.stops.map((s) => `${s.agency}:${s.name}`), ["bart:Fremont", "bart:Union City", "vta:Karina", "vta:Orchard Station", "vta:Tasman, Great America", "vta:Winchester Station"]);
    assert.ok(doc.stops.every((s) => Object.keys(s).join() === "id,name,agency,lat,lon"));
  });

  it("uses parent stations, not platforms; leaves out buses, unserved parents and stations outside the corridor", () => {
    const out = join(dir, "stops2.json");
    run(out);
    const ids = JSON.parse(readFileSync(out, "utf8")).stops.map((s) => s.id);
    assert.ok(ids.includes("bart:FRMT") && ids.includes("bart:UCTY"));
    for (const gone of ["bart:FRMT_1", "bart:RICH", "bart:UNSERVED", "bart:BUS1", "vta:2001"]) assert.ok(!ids.includes(gone), gone);
  });

  it("merges the two directional platforms of a light-rail station at their mean position, and tidies capitals", () => {
    const out = join(dir, "stops3.json");
    run(out);
    const stops = JSON.parse(readFileSync(out, "utf8")).stops;
    const orchard = stops.filter((s) => s.name === "Orchard Station");
    assert.equal(orchard.length, 1);
    assert.deepEqual([orchard[0].id, orchard[0].lat, orchard[0].lon], ["vta:1001", 37.38685, -121.94035]);
    assert.ok(stops.some((s) => s.name === "Karina"));
  });

  it("records each feed's version in about, so every stop traces to a feed", () => {
    const out = join(dir, "stops4.json");
    run(out);
    const { about } = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(about.sources.map((s) => [s.agency, s.operator, s.version, s.stations]), [["bart", "BA", "FIXTURE-BA-7", 2], ["vta", "SC", "FIXTURE-SC-3", 4]]);
    assert.equal(about.sources[0].start, "20261101");
  });

  it("rebuilds byte for byte, sorted by agency then name, one stop per line", () => {
    const a = join(dir, "a.json"), b = join(dir, "b.json");
    run(a); run(b);
    assert.equal(readFileSync(a, "utf8"), readFileSync(b, "utf8"));
    const lines = readFileSync(a, "utf8").trim().split("\n");
    assert.equal(lines.length, 2 + 6 + 1);
  });

  it("fails clearly when a feed has no rail, or records no version", () => {
    const noRail = zip({ "routes.txt": "route_id,route_type\nB,3\n", "trips.txt": "route_id,trip_id\nB,b\n", "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\n1,A,37.4,-122.0\n", "stop_times.txt": "trip_id,stop_id\nb,1\n" });
    writeFileSync(join(dir, "norail.zip"), noRail);
    const r = run(join(dir, "x.json"), join(dir, "norail.zip"));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /no rail routes/);
    const noInfo = zip({ "routes.txt": "route_id,route_type\nR,1\n", "trips.txt": "route_id,trip_id\nR,t\n", "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\n1,A,37.4,-122.0\n", "stop_times.txt": "trip_id,stop_id\nt,1\n" });
    writeFileSync(join(dir, "noinfo.zip"), noInfo);
    const q = run(join(dir, "y.json"), join(dir, "noinfo.zip"));
    assert.notEqual(q.status, 0);
    assert.match(q.stderr, /feed_info/);
  });
});
