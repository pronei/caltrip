/** SacRT's light rail, read from a cut of its feed January_2027 (`fixtures/sacrt/README.md`): every number here is the feed's. */
import { describe, expect, it } from "vitest";
import { readSystem } from "../src/core/read.ts";
import { systemEntry } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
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
