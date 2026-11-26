import type { Network } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { createCorridor } from "../map/corridor";
import { mapStations } from "../map/server";
import type { TimetableFeed } from "../map/timetable";
import { caltrainFrom, lineFeatures, pageOffsetMs, stopFeatures, timetableVehicles } from "./network";
import { pageNetwork, pageNetworkFrom, previewLines, sideOf, type PageNetwork } from "./server";
import { defaults, type SystemsOn } from "./systems";
import type { LngLat, MapVehicle } from "../map/model";

const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const N: PageNetwork = {
  about: { feed: "RG", version: "test", built: "2026-11-25", weekday: "20261125", saturday: "20261128" },
  lines: [
    { id: "caltrain", system: "caltrain", name: "Caltrain", color: "#15171c", shape: [[-122.4, 37.8], [-122.2, 37.5]], side: 0, lengthM: 37_000 },
    { id: "bart:yellow", system: "bart", name: "Yellow", color: "#ffe800", shape: [[-122.41, 37.8], [-122.21, 37.5]], side: 1, lengthM: 37_000 },
    { id: "bart:red", system: "bart", name: "Red", color: "#ff0000", shape: [[-122.41, 37.8], [-122.21, 37.5]], side: 1, lengthM: 37_000 },
    { id: "vta:blue-line", system: "vta", name: "Blue Line", color: "#007acc", shape: [[-121.9, 37.4], [-121.8, 37.3]], side: 0, lengthM: 14_000 },
  ],
  stations: [
    { id: "millbrae", system: "caltrain", name: "Millbrae", at: [-122.38, 37.6] },
    { id: "bart:millbrae", system: "bart", name: "Millbrae", at: [-122.386, 37.6] },
    { id: "vta:baypointe", system: "vta", name: "Baypointe", at: [-121.9, 37.4] },
  ],
  interchanges: { millbrae: ["bart"] },
  empty: ["rail"],
};
/** A line `m` metres east of every point of `line`. */
const east = (line: LngLat[], m: number): LngLat[] => line.map(([x, y]) => [x + m / (111_195 * Math.cos((y * Math.PI) / 180)), y]);

describe("lineFeatures", () => {
  it("leaves out systems that are off", () => {
    expect(new Set(lineFeatures(N, { ...defaults(), bart: false }, null).features.map((f) => f.properties.system))).toEqual(new Set(["caltrain", "vta"]));
  });
  it("several systems on: no offsets, no line colours", () => {
    for (const f of lineFeatures(N, defaults(), null).features) expect([f.properties.offset, f.properties.solo, f.properties.color]).toEqual([0, false, ""]);
  });
  it("one system on: its lines sit side by side in their own colours, sorted by id", () => {
    const fs = lineFeatures(N, { ...allOff, bart: true }, "bart").features;
    expect(fs.map((f) => f.properties.offset)).toEqual([-0.5, 0.5]);
    expect(fs.map((f) => f.properties.color)).toEqual(["#ff0000", "#ffe800"]);
    expect(fs.every((f) => f.properties.solo)).toBe(true);
  });
  it("carries each line's side for the near band", () => {
    expect(lineFeatures(N, defaults(), null).features.find((f) => f.properties.id === "bart:red")!.properties.side).toBe(1);
  });
});

describe("stopFeatures", () => {
  it("Caltrain's stops are not in stopFeatures: they are drawn as station marks", () => {
    const fs = stopFeatures(N, defaults()).features;
    expect(fs.some((f) => f.properties.system === "caltrain")).toBe(false);
    expect(fs.map((f) => f.properties.id)).toEqual(["bart:millbrae", "vta:baypointe"]);
  });
  it("leaves out systems that are off", () => {
    expect(stopFeatures(N, { ...defaults(), vta: false }).features.map((f) => f.properties.id)).toEqual(["bart:millbrae"]);
  });
});

describe("sideOf", () => {
  const north: LngLat[] = [[-122.2, 37.40], [-122.2, 37.45], [-122.2, 37.50]];
  it("a line 60 m east of a northbound line is on its right; west is left; one 5 km away is 0", () => {
    expect(sideOf(east(north, 60), north)).toBe(1);
    expect(sideOf(east(north, -60), north)).toBe(-1);
    expect(sideOf(east(north, 5000), north)).toBe(0);
  });
  it("follows the reference line's direction", () => {
    expect(sideOf(east(north, 60), [...north].reverse())).toBe(-1);
  });
});

describe("the page network", () => {
  const net = pageNetwork();
  it("carries no feed ids or stop lists", () => {
    expect(JSON.stringify(net)).not.toMatch(/routeIds|stopIds|"stops"|alongM/);
  });
  it("has Caltrain, BART, VTA and Muni with lines, and stations at their places", () => {
    for (const s of ["caltrain", "bart", "vta", "muni"]) expect(net.lines.some((l) => l.system === s)).toBe(true);
    expect(net.stations.find((s) => s.id === "millbrae")?.system).toBe("caltrain");
    expect(net.interchanges.millbrae).toEqual(["bart"]);
  });
  it("puts BART beside Caltrain at Millbrae on one side, and VTA's far lines on neither", () => {
    expect(Math.abs(net.lines.find((l) => l.id === "bart:red")!.side)).toBe(1);
    expect(net.lines.find((l) => l.id === "caltrain")!.side).toBe(0);
  });
  it("a system with no lines is listed as empty", () => {
    const raw: Network = { about: net.about, systems: [{ id: "caltrain", operators: ["CT"], lines: [], stations: [] }, { id: "rail", operators: [], lines: [], stations: [] }], interchanges: {} };
    expect(pageNetworkFrom(raw).empty).toEqual(["caltrain", "bart", "vta", "muni", "ferry", "rail"]);
    expect(net.empty).toEqual([]);
  });
  it("the preview thins every on-at-first line other than Caltrain's to 60 points", () => {
    const p = previewLines();
    expect(p.length).toBeGreaterThan(10);
    expect(new Set(p.map((l) => l.system))).toEqual(new Set(["bart", "vta", "muni"]));
    for (const l of p) expect(l.d.length).toBeLessThanOrEqual(60);
  });
});

describe("Caltrain's trains from the network view", () => {
  const corridor = createCorridor(mapStations());
  const iso = (t: number) => new Date(t).toISOString();
  const AT = Date.parse("2026-11-26T18:00:00-08:00");
  const feed = { schedule: { train: (n: number) => (n === 522 ? { service: "express", direction: "sb", stops: [{ stationId: "san-francisco" }, { stationId: "san-jose-diridon" }] } : undefined) } } as unknown as Pick<TimetableFeed, "schedule">;
  const v = (o: Partial<NetworkVehicle>): NetworkVehicle => ({
    id: "522", system: "caltrain", line: "caltrain", alongM: 47_000, asOf: iso(AT), source: "reported", provenance: "live",
    prev: { station: "menlo-park", alongM: 46_243, at: iso(AT - 60_000) }, next: { station: "palo-alto", alongM: 48_299, at: iso(AT + 60_000) }, ...o,
  });
  it("a train between two stops is between them, as far along as its alongM says", () => {
    const [t] = caltrainFrom([v({})], feed, corridor);
    expect(t.train).toBe(522);
    expect(t.between).toEqual(["menlo-park", "palo-alto"]);
    expect(t.fraction).toBeCloseTo((47_000 - 46_243) / (48_299 - 46_243), 3);
    expect(t.service).toBe("express");
    expect(t.direction).toBe("sb");
    expect(t.provenance).toBe("live");
    expect(t.estimated).toBeUndefined();
    expect(Number.isFinite(t.lat) && Number.isFinite(t.lon)).toBe(true);
  });
  it("a standing train is at its station", () => {
    const [t] = caltrainFrom([v({ standing: "palo-alto", alongM: 48_299 })], feed, corridor);
    expect(t.between).toEqual(["palo-alto", "palo-alto"]);
    expect(t.fraction).toBe(0);
    expect(t.boarding).toBe(true);
  });
  it("a train number missing from the timetable slice is kept, as a Local, its direction from its travel", () => {
    const list = caltrainFrom([v({ id: "999", reverse: true, prev: { station: "palo-alto", alongM: 48_299, at: iso(AT) }, next: { station: "menlo-park", alongM: 46_243, at: iso(AT + 60_000) } })], feed, corridor);
    expect(list).toHaveLength(1);
    expect(list[0].service).toBe("local");
    expect(list[0].direction).toBe("nb");
    expect(list[0].between).toEqual(["palo-alto", "menlo-park"]);
  });
  it("a trip first seen mid-run (no prev) is between the stop before its next one and that stop", () => {
    const [t] = caltrainFrom([v({ prev: undefined })], feed, corridor);
    expect(t.between).toEqual(["menlo-park", "palo-alto"]);
  });
  it("estimated and timetable places say so; other systems are left out", () => {
    const list = caltrainFrom([v({ source: "estimated" }), v({ id: "bart:1", system: "bart", line: "bart:red" })], feed, corridor);
    expect(list).toHaveLength(1);
    expect(list[0].estimated).toBe("stop-times");
    expect(caltrainFrom([v({ source: "timetable" })], feed, corridor)[0].provenance).toBe("schedule");
  });
});

describe("Caltrain's timetable-only trains on the network line", () => {
  const corridor = createCorridor(mapStations());
  const AT = Date.parse("2026-11-26T18:00:00-08:00");
  const t: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["menlo-park", "palo-alto"], fraction: 0.5, asOf: "", provenance: "schedule", service: "local", direction: "nb", boarding: false };
  it("each becomes a hollow mark where the timetable puts it, its direction its travel", () => {
    const [v] = timetableVehicles([t], corridor, AT);
    const mp = corridor.station("menlo-park")!.measure, pa = corridor.station("palo-alto")!.measure;
    expect(v).toMatchObject({ id: "150", system: "caltrain", line: "caltrain", source: "timetable", provenance: "schedule", reverse: true, asOf: new Date(AT).toISOString() });
    expect(v.alongM).toBeCloseTo((mp + pa) / 2, 0);
  });
});

describe("the page's clock", () => {
  const L = (o: { status?: string; clockOffsetMs?: number | null; offsetMs?: number }) => ({ status: "live", clockOffsetMs: null, offsetMs: 0, ...o }) as never;
  it("follows the network stream's heartbeat, 511's too", () => {
    expect(pageOffsetMs(L({ clockOffsetMs: -300_000 }), null)).toBe(-300_000);
    expect(pageOffsetMs(L({ clockOffsetMs: -300_400 }), null)).toBe(-300_000); // to the second: heartbeat noise doesn't move marks
  });
  it("with no network topic, follows the vehicles stream (a replay's evening, or 511's clock)", () => {
    expect(pageOffsetMs(L({ status: "not-found" }), L({ clockOffsetMs: 7_000 }))).toBe(7_000);
    expect(pageOffsetMs(L({ status: "not-found" }), L({ offsetMs: -3_600_000 }))).toBe(-3_600_000);
  });
  it("is the device's with no service", () => {
    expect(pageOffsetMs(null, null)).toBe(0);
  });
});
