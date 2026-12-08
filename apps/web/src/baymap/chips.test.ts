import { describe, expect, it } from "vitest";
import type { MapVehicle } from "../map/model";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { AGEING_SECONDS, chipBox, chipMode, chooseSides, homeSide, markState, netMarkState, overlaps, type Box, type ChipAsk } from "./chips";

const NOW = Date.parse("2026-11-24T17:57:00-08:00");
const T: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: new Date(NOW - 10_000).toISOString(), provenance: "live", service: "local", direction: "sb", boarding: false };

describe("chips", () => {
  it("wide screens always draw chips", () => {
    for (const b of ["far", "middle", "near"] as const) for (const picked of [true, false]) expect(chipMode(b, true, picked)).toBe("chip");
  });
  it("a phone in the far band draws dots, except the picked train", () => {
    expect(chipMode("far", false, false)).toBe("dot");
    expect(chipMode("far", false, true)).toBe("chip");
  });
  it("a phone in the middle and near bands draws chips", () => {
    expect(chipMode("middle", false, false)).toBe("chip");
    expect(chipMode("near", false, false)).toBe("chip");
  });
});

describe("what a train's mark says", () => {
  it("tells reported, ageing, estimated and timetable apart", () => {
    expect(markState(T, NOW)).toBe("reported");
    expect(markState({ ...T, asOf: new Date(NOW - (AGEING_SECONDS + 1) * 1000).toISOString() }, NOW)).toBe("ageing");
    expect(markState({ ...T, estimated: "stop-times" }, NOW)).toBe("estimated");
    expect(markState({ ...T, provenance: "schedule" }, NOW)).toBe("timetable");
  });
  it("never says picked: a picked train is its badge, and its dot under the badge keeps what it knows", () => {
    const states = [T, { ...T, estimated: "stop-times" as const }, { ...T, provenance: "schedule" as const }].map((t) => markState(t, NOW));
    expect(states).not.toContain("picked");
  });
});


describe("another system's train's mark", () => {
  const V: NetworkVehicle = { id: "bart:1", system: "bart", line: "bart:green", alongM: 1, asOf: new Date(NOW - 10_000).toISOString(), source: "reported", provenance: "live" };
  it("says how its place is known in the kit's shapes", () => {
    expect(netMarkState({ ...V, source: "timetable" }, NOW)).toBe("timetable");
    expect(netMarkState({ ...V, source: "estimated", asOf: new Date(NOW - 600_000).toISOString() }, NOW)).toBe("estimated");
    expect(netMarkState(V, NOW)).toBe("reported");
    expect(netMarkState({ ...V, asOf: new Date(NOW - AGEING_SECONDS * 1000).toISOString() }, NOW)).toBe("reported");
    expect(netMarkState({ ...V, asOf: new Date(NOW - (AGEING_SECONDS + 1) * 1000).toISOString() }, NOW)).toBe("ageing");
    expect(netMarkState({ ...V, asOf: "" }, NOW)).toBe("reported");
  });
});

describe("a chip keeps clear of the station names (#187)", () => {
  // A name 60px wide to the right of a station at (100, 100), as MapLibre places one with its "left" anchor.
  const hillsdale: Box = { left: 110, top: 92, right: 170, bottom: 108 };
  const under = (names: Box[]) => (b: Box) => names.filter((n) => overlaps(n, b)).length;
  const sb: ChipAsk = { x: 100, y: 100, w: 32, home: "right" };

  it("sits on its own side: northbound left of its dot, southbound right", () => {
    expect(homeSide("nb")).toBe("left");
    expect(homeSide("sb")).toBe("right");
    expect(chooseSides([sb, { ...sb, home: "left" }], under([]))).toEqual(["right", "left"]);
  });
  it("steps to the other side of its dot when its own covers a name", () => {
    expect(chooseSides([sb], under([hillsdale]))).toEqual(["left"]);
  });
  it("goes above, then below, when both sides cover a name", () => {
    const west: Box = { left: 30, top: 92, right: 90, bottom: 108 };
    expect(chooseSides([sb], under([hillsdale, west]))).toEqual(["above"]);
    const north: Box = { left: 70, top: 60, right: 130, bottom: 90 };
    expect(chooseSides([sb], under([hillsdale, west, north]))).toEqual(["below"]);
  });
  it("tries the corners when above and below are taken too", () => {
    const west: Box = { left: 30, top: 92, right: 90, bottom: 108 };
    const north: Box = { left: 70, top: 60, right: 130, bottom: 90 };
    const south: Box = { left: 70, top: 110, right: 130, bottom: 140 };
    // Its own side's corners first: above-right is clear of Hillsdale (which starts 8px down) only if Hillsdale is low.
    expect(chooseSides([sb], under([{ ...hillsdale, top: 95 }, west, { ...north, right: 105 }, south]))).toEqual(["above-right"]);
  });
  it("takes the spot covering least where every spot covers something, a name's edge before its middle", () => {
    // Every spot meets a name; on its right Hillsdale is only touched, 2px deep.
    const edge: Box = { left: 140, top: 60, right: 200, bottom: 140 };
    const deep = [{ left: 0, top: 0, right: 99, bottom: 200 }, { left: 0, top: 0, right: 200, bottom: 89 }, { left: 0, top: 111, right: 200, bottom: 200 }];
    expect(chooseSides([sb], under([edge, ...deep]))).toEqual(["right"]);
  });
  it("moves a chip placed earlier to make way for one placed after it", () => {
    // 150 at Hillsdale, its name to the right, steps left; then 523, northbound just up the line, has 150's chip on
    // its own side, Hillsdale's name on the other and San Mateo's above. 150 moves below and 523 keeps its side.
    const t150: ChipAsk = { x: 363, y: 507, w: 42, home: "right" };
    const t523: ChipAsk = { x: 355, y: 495, w: 42, home: "left" };
    const names = [{ left: 373, top: 498, right: 430, bottom: 514 }, { left: 330, top: 462, right: 415, bottom: 480 }];
    expect(chooseSides([t150, t523], under(names))).toEqual(["below", "left"]);
  });
  it("keeps clear of the chips placed before it", () => {
    // Two southbound trains a few pixels apart: the second's own side is the first's chip.
    expect(chooseSides([sb, { ...sb, x: 104 }], under([]))).toEqual(["right", "left"]);
  });
  it("goes back to its own side once it is free, and otherwise keeps a free spot it has", () => {
    expect(chooseSides([{ ...sb, was: "left" }], under([]))).toEqual(["right"]);
    const west: Box = { left: 30, top: 92, right: 90, bottom: 108 };
    expect(chooseSides([{ ...sb, was: "below" }], under([hillsdale, west]))).toEqual(["below"]);
  });
  it("measures the boxes the CSS draws: 12px off the dot's centre, 21px off a picked train's", () => {
    expect(chipBox(100, 100, "right", 32)).toEqual({ left: 112, top: 90, right: 144, bottom: 110 });
    expect(chipBox(100, 100, "left", 32)).toEqual({ left: 56, top: 90, right: 88, bottom: 110 });
    expect(chipBox(100, 100, "above", 32)).toEqual({ left: 84, top: 68, right: 116, bottom: 88 });
    expect(chipBox(100, 100, "below", 32, true)).toEqual({ left: 84, top: 121, right: 116, bottom: 141 });
    expect(chipBox(100, 100, "above-left", 32)).toEqual({ left: 61, top: 73, right: 93, bottom: 93 });
    expect(chipBox(100, 100, "below-right", 32, true)).toEqual({ left: 115, top: 115, right: 147, bottom: 135 });
  });
});
