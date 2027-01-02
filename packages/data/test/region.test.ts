/** A region's files: Sacramento's from the cut of SacRT's feed January_2027, and a made-up region of two systems. */
import { gzipSync } from "node:zlib";
import { describe, expect, expectTypeOf, it } from "vitest";
import { readSystem } from "../src/core/read.ts";
import { buildRegion, regionChanges, regionReport, regionText, type RegionNetwork, type RegionSystem } from "../src/core/region.ts";
import { regionById, systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import { tripsOf } from "../src/core/timetable.ts";
import type { Region, SystemFeed } from "../src/core/types.ts";
import type { Network, NetworkSystem, SystemId } from "../src/network/index.ts";
import { commuterEntry, commuterFeed, commuterSource } from "./fixtures/synthetic-commuter.ts";
import { lightRailEntry, lightRailFeed, lightRailSource } from "./fixtures/synthetic-lightrail.ts";
import { sacrtFeed } from "./fixtures/sacrt/index.ts";
// @ts-expect-error A plain script, without types.
import { ranks } from "../../../tools/map/lib/network.mjs";

const fetched = { url: "https://example.org/gtfs.zip", fetchedAt: "2027-01-02T12:00:00.000Z" };
const sacrt = readSystem(sacrtFeed, systemEntry("sacrt")!, sourceOf("sacrt")!);
const sac = regionById("sac")!;
const files = buildRegion(sac, [{ read: sacrt, ...fetched }], ranks);
const { network, timetable } = files;
const [system] = network.systems;
const stations = system!.stations;

describe("Sacramento's files", () => {
  it("are reported with every number the feed gives", () => {
    expect(regionReport(files)).toEqual([
      "region sac: feed sacrt January_2027, 20270103 to 20270403",
      "sacrt: 2 lines, 55 stations (49 with two platforms, 6 with one), 55 of 55 on a line, 693 trips, 3 calendars, fares none",
      "sacrt:blue: Blue, 31 stations, to CRC Station, to Watt/I-80 Station",
      "sacrt:gold: Gold, 30 stations, to Sacramento Valley Station, to Historic Folsom Station",
      "sacrt:employee-platform-station: the feed lets nobody board or leave here",
    ]);
  });
  it("say on each where the data is from, its version, its dates and when it was fetched", () => {
    expect(network.about).toEqual({
      region: "sac", feed: "sacrt", version: "January_2027", built: "2027-01-02", weekday: "20270106", saturday: "20270109",
      sources: [{ system: "sacrt", agency: "Sacramento Regional Transit", url: fetched.url, version: "January_2027", start: "20270103", end: "20270403", fetchedAt: fetched.fetchedAt }],
    });
    expect(timetable.about).toEqual(network.about);
  });
  it("name each direction for the station it ends at, and carry no headsign and no fare zone", () => {
    const names = new Set(stations.map((s) => `to ${s.name}`));
    for (const d of system!.lines.flatMap((l) => l.directions)) expect(names).toContain(d);
    expect(sacrtFeed["trips.txt"]).toContain("BLUE LINE TO CRC");
    for (const text of Object.values(regionText(files))) expect(text).not.toMatch(/line to|fareZone|zone_id/i);
  });
  it("keep a station's platforms, and rank every station", () => {
    expect(stations.find((s) => s.id === "sacrt:8th-h-station")).toEqual({
      id: "sacrt:8th-h-station", name: "8th & H Station", lon: expect.any(Number), lat: expect.any(Number), rank: expect.any(Number), stopIds: ["7095"],
      platforms: [{ id: "7095", name: "8th & H Station (NB)", lon: expect.any(Number), lat: expect.any(Number) }],
    });
    const rank = (id: string) => stations.find((s) => s.id === `sacrt:${id}`)!.rank;
    for (const end of ["sacramento-valley-station", "historic-folsom-station", "crc-station", "watt-i-80-station"]) expect(rank(end), end).toBe(0);
    expect(new Set(stations.map((s) => s.rank))).toEqual(new Set([0, 1, 2]));
  });
  it("list a line's stations in order, none past its end, and its track the other way", () => {
    for (const l of system!.lines) {
      const along = l.stops.map((s) => s.alongM);
      expect(along).toEqual([...along].sort((a, b) => a - b));
      expect(along.at(-1)).toBeLessThanOrEqual(l.lengthM);
      expect(l.back!.stops.map((s) => s.station).every((id) => stations.some((s) => s.id === id))).toBe(true);
      expect(l.back!.apart.length).toBeGreaterThan(0);
    }
  });
  it("give back every trip with its times", () => {
    const [times] = timetable.systems;
    const plain = sacrt.trips.map(({ id, line, direction, calendar, stops }) => ({ id, line, direction, calendar, stops }));
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
    expect(tripsOf(times!).sort(byId)).toEqual(plain.sort(byId));
    expect(times!.patterns).toHaveLength(10);
    expect(times!.timezone).toBe("America/Los_Angeles");
    expect(times!.calendars["1"]!.removed).toEqual(["20270118"]);
  });
  it("are small enough for the map to fetch", () => {
    expect(gzipSync(JSON.stringify(timetable)).length).toBeLessThan(60 * 1024);
  });
  it("are written as JSON, a line each for stations and lines", () => {
    const text = regionText(files);
    expect(JSON.parse(text.network)).toEqual(network);
    expect(JSON.parse(text.timetable)).toEqual(timetable);
    expect(text.network.split("\n").filter((l) => l.includes('"stopIds"'))).toHaveLength(55);
  });
});

describe("what a build refuses", () => {
  const build = (region: Region, read: SystemFeed) => () => buildRegion(region, [{ read, ...fetched }], ranks);
  it("a feed the reader dropped rows of", () => {
    expect(build(sac, { ...sacrt, notes: ["trip 1: unknown stop 2"] })).toThrow("sacrt: trip 1: unknown stop 2");
  });
  it("a station outside the region's box", () => {
    expect(build({ ...sac, bbox: [-121.65, 38.4, -121.3, 38.75] }, sacrt)).toThrow(/sacrt:historic-folsom-station is outside the region's box/);
  });
  it("a station on no line", () => {
    const lines = sacrt.system.lines.map((l) => ({ ...l, stops: l.stops.filter((s) => s.stop !== "sacrt:8th-h-station") }));
    expect(build(sac, { ...sacrt, system: { ...sacrt.system, lines } })).toThrow("sacrt:8th-h-station is on no line");
  });
  it("a direction that isn't called by a station's name", () => {
    const lines = sacrt.system.lines.map((l) => ({ ...l, directions: ["BLUE LINE TO CRC", l.directions[1]] as [string, string] }));
    expect(build(sac, { ...sacrt, system: { ...sacrt.system, lines } })).toThrow(/BLUE LINE TO CRC.* names no station/);
  });
});

describe("what changed since the last build", () => {
  const again = buildRegion(sac, [{ read: sacrt, ...fetched, fetchedAt: "2027-01-11T13:00:00.000Z" }], ranks);
  it("is nothing when only the day of the fetch moved", () => expect(regionChanges(files, again)).toEqual([]));
  it("names the version, the stations and the trips that did", () => {
    const fewer = sacrtFeed["trips.txt"]!.split("\n").filter((l) => !/,54681\s*$/.test(l)).join("\n");
    const info = sacrtFeed["feed_info.txt"]!.replace("January_2027", "April_2027");
    const stops = sacrtFeed["stops.txt"]!.replaceAll("Glenn Station", "Glenn Park Station");
    const next = buildRegion(sac, [{ read: readSystem({ ...sacrtFeed, "trips.txt": fewer, "feed_info.txt": info, "stops.txt": stops }, systemEntry("sacrt")!, sourceOf("sacrt")!), ...fetched }], ranks);
    expect(regionChanges(files, next)).toEqual([
      "feed: January_2027 → April_2027",
      "station added: sacrt:glenn-park-station",
      "station removed: sacrt:glenn-station",
      "sacrt trips: 693 → 685",
    ]);
  });
  it("says so when what moved is none of those", () => {
    const moved = { ...sacrt, calendars: { ...sacrt.calendars, 6: { ...sacrt.calendars["6"]!, removed: ["20270213"] } } };
    expect(regionChanges(files, buildRegion(sac, [{ read: moved, ...fetched }], ranks))).toEqual(["times, dates, track or places moved; the counts are the same"]);
  });
  it("is everything when there was no build before", () => expect(regionChanges(undefined, files)).toEqual(["first build"]));
});

describe("a made-up region of two systems", () => {
  const plains: Region = { id: "plains", name: "Plains", bbox: [-101, 39, -99, 41], systems: ["prairie", "tramway"], built: ["prairie", "tramway"] };
  const whole = { ...lightRailFeed, "stop_times.txt": lightRailFeed["stop_times.txt"]!.split("\n").filter((l) => !l.includes("ghost")).join("\n") };
  const reads = [
    { read: readSystem(commuterFeed, commuterEntry, commuterSource), ...fetched },
    { read: readSystem(whole, lightRailEntry, { ...lightRailSource, headsigns: false }), ...fetched },
  ];
  const built = buildRegion(plains, reads, ranks);

  it("has both, each with its own trips, calendars and time zone", () => {
    expect(built.network.systems.map((s) => [s.id, s.lines.length])).toEqual([["prairie", 1], ["tramway", 2]]);
    expect(built.timetable.systems.map((s) => [s.id, s.timezone, Object.keys(s.calendars)])).toEqual([["prairie", "America/Chicago", ["weekday"]], ["tramway", "America/Denver", ["d1", "d2"]]]);
    expect(built.network.about).toMatchObject({ feed: "prairie+tramway", sources: [{ system: "prairie" }, { system: "tramway" }] });
  });
  it("keeps an arrival that differs, a label and a time past midnight", () => {
    const trips = tripsOf(built.timetable.systems[0]!);
    expect(trips.find((t) => t.id === "t101")).toMatchObject({ label: "101", stops: [{ departs: "06:00" }, { departs: "06:12", arrives: "06:10" }, { departs: "06:20" }, { departs: "06:35" }] });
    expect(trips.find((t) => t.id === "t103")!.stops.at(-1)!.departs).toBe("24:13");
  });
});

it("has the shape of the Bay's network.json, whatever its systems are called (checked by tsc)", () => {
  expectTypeOf<Omit<RegionSystem, "id"> & { id: SystemId }>().toExtend<NetworkSystem>();
  expectTypeOf<RegionNetwork["about"]>().toExtend<Network["about"]>();
  expectTypeOf<keyof Network>().toEqualTypeOf<keyof RegionNetwork>();
});
