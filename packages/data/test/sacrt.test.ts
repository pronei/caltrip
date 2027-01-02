/** SacRT's light rail, read from a cut of its feed January_2027 (`fixtures/sacrt/README.md`): every number here is the feed's. */
import { describe, expect, it } from "vitest";
import { closest, lengthM } from "../src/core/geo.ts";
import { readSystem } from "../src/core/read.ts";
import { systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import type { LngLat } from "../src/core/types.ts";
import { sacrtFeed } from "./fixtures/sacrt/index.ts";

const read = readSystem(sacrtFeed, systemEntry("sacrt")!, sourceOf("sacrt")!);
const { lines, stops } = read.system;

describe("SacRT's stations", () => {
  it("are 55, 49 of two platforms and 6 of one", () => {
    expect(stops).toHaveLength(55);
    expect(stops.filter((s) => s.platforms?.length === 2)).toHaveLength(49);
    expect(stops.filter((s) => s.platforms?.length === 1).map((s) => s.name).sort()).toEqual([
      "7th & Capitol Station", "7th & I/County Center Station", "8th & Capitol Station", "8th & H Station", "8th & K Station", "St Rose of Lima Park Station",
    ]);
  });
  it("keep their platforms as the feed writes them", () => {
    expect(stops.find((s) => s.name === "Cathedral Square Station")).toMatchObject({
      id: "sacrt:cathedral-square-station",
      stopIds: ["7011", "7038"],
      platforms: [
        { id: "7011", name: "Cathedral Square Station (WB)", lon: expect.any(Number), lat: expect.any(Number) },
        { id: "7038", name: "Cathedral Square Station (EB)", lon: expect.any(Number), lat: expect.any(Number) },
      ],
    });
    expect(new Set(stops.flatMap((s) => s.platforms!.map((p) => p.id))).size).toBe(104);
  });
  it("say where the feed lets nobody board or leave a train", () => {
    expect(stops.filter((s) => s.noBoarding).map((s) => s.name)).toEqual(["Employee Platform Station"]);
  });
  it("are all on a line", () => {
    const on = new Set(lines.flatMap((l) => l.stops.map((s) => s.stop)));
    expect(stops.filter((s) => !on.has(s.id))).toEqual([]);
    expect(lines.map((l) => [l.name, l.stops.length])).toEqual([["Gold", 30], ["Blue", 31]]);
  });
});

describe("SacRT's trips", () => {
  it("are the 693 of its two light-rail lines, and no bus's", () => {
    expect(lines.map((l) => l.routeIds)).toEqual([["507"], ["533"]]);
    expect(read.trips).toHaveLength(693);
    expect(read.trips.flatMap((t) => t.stops)).toHaveLength(18_979);
  });
  it("run on three calendars, with the one holiday swap", () => {
    expect(Object.keys(read.calendars)).toEqual(["1", "6", "7"]);
    expect(read.calendars["1"]!.removed).toEqual(["20270118"]);
    expect(read.calendars["7"]!.added).toEqual(["20270118"]);
  });
  it("lose nothing in the reading, and pass the stations in the lines' order", () => {
    expect(read.notes).toEqual([]);
    expect(read.lineNotes).toEqual([]);
  });
  it("have no fare", () => expect(read.system.fares).toEqual({ kind: "none" }));
});

describe("SacRT's track", () => {
  const away = (line: LngLat[], stop: string): number => {
    const { lon, lat } = stops.find((s) => s.id === `sacrt:${stop}`)!;
    return lengthM([closest(line, [lon, lat]).point, [lon, lat]]);
  };

  it("is there both ways downtown, where the two directions use different streets", () => {
    for (const [line, there, back] of [
      ["sacrt:gold", ["8th-capitol-station", "8th-k-station", "8th-h-station"], ["7th-capitol-station", "7th-i-county-center-station"]],
      // St Rose of Lima Park is on track both directions use; only direction 1 stops there.
      ["sacrt:blue", ["7th-capitol-station", "st-rose-of-lima-park-station"], ["8th-capitol-station"]],
    ] as const) {
      const { shape } = lines.find((l) => l.id === line)!;
      const way = read.back![line]!;
      for (const s of there) expect(away(shape, s), `${line} ${s}`).toBeLessThan(20);
      for (const s of back) {
        expect(away(shape, s), `${line} ${s}`).toBeGreaterThan(60);
        expect(away(way.shape, s), `${line} ${s}`).toBeLessThan(20);
        expect(Math.min(...way.apart.map((piece) => away(piece, s))), `${line} ${s}`).toBeLessThan(20);
      }
    }
  });
  it("runs apart for under a kilometre and a half of each line, not beside itself the whole way", () => {
    for (const { id } of lines) expect(read.back![id]!.apart.reduce((m, piece) => m + lengthM(piece), 0), id).toBeLessThan(1_500);
  });
  it("lists the stations of direction 1 in the order its trains call", () => {
    for (const { id } of lines) {
      const longest = read.trips.filter((t) => t.line === id && t.direction === 1).reduce((a, b) => (b.stops.length > a.stops.length ? b : a));
      expect(read.back![id]!.stops.map((s) => s.stop)).toEqual(longest.stops.map((s) => s.stop));
    }
  });
});

describe("SacRT's directions", () => {
  it("are called by where their longest trips end", () => {
    expect(lines.map((l) => l.directions)).toEqual([["Sacramento Valley Station", "Historic Folsom Station"], ["CRC Station", "Watt/I-80 Station"]]);
  });
});
