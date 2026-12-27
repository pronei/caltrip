import { describe, expect, it } from "vitest";
import { createCorridor } from "../map/corridor";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { MapVehicle } from "../map/model";
import { mapStations } from "../map/server";
import { readPick, resolvePick, stationOfPick, withPick } from "./selection";
import { howKnown, trainSaid, whereIs } from "./words";

const C = createCorridor(mapStations());
const NOW = Date.parse("2026-11-24T17:57:00-08:00");
const iso = (t: number) => new Date(t).toISOString();
const T: MapVehicle = { train: 150, lat: 37.5, lon: -122.3, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: iso(NOW - 40_000), provenance: "live", service: "local", direction: "sb", boarding: false };
const TRAINS: MapVehicle[] = [T, { ...T, train: 522, service: "express" }];

describe("picking a train", () => {
  it("reads a Caltrain number or a system id, and nothing else", () => {
    expect(readPick("?train=522")).toBe("522");
    expect(readPick("?a=1&train=101")).toBe("101");
    expect(readPick("?train=bart:1234-A")).toBe("bart:1234-A");
    // 511's ids carry the agency after the system: VTA, Muni, the ferries and regional rail.
    for (const id of ["vta:SC:4043092", "muni:SF:12132629", "rail:AM:545", "ferry:SB:20261102_20270228_oa_wknd1_oa_8"]) expect(readPick(`?train=${encodeURIComponent(id)}`)).toBe(id);
    for (const bad of ["", "?train=", "?train=99999", "?train=<script>", "?train=522;drop", "?train=..%2F", "?train=%3Cscript%3E", "?train=BART:1"]) expect(readPick(bad)).toBeNull();
  });
  it("a pick that isn't on the line is missing, not a crash", () => {
    expect(resolvePick("9999", TRAINS)).toEqual({ kind: "missing", id: "9999" });
    expect(resolvePick("bart:1234-A", TRAINS)).toEqual({ kind: "missing", id: "bart:1234-A" });
    expect(resolvePick(null, TRAINS)).toEqual({ kind: "none" });
    expect(resolvePick("522", TRAINS)).toEqual({ kind: "train", train: TRAINS[1] });
  });
  it("another system's train is picked from the network view; one not in it is missing", () => {
    const NET = [{ id: "bart:123", system: "bart", line: "bart:red", alongM: 1, asOf: iso(NOW), source: "estimated", provenance: "live" }, { id: "522", system: "caltrain", line: "caltrain", alongM: 1, asOf: iso(NOW), source: "reported", provenance: "live" }] as NetworkVehicle[];
    expect(resolvePick("bart:123", [], NET)).toEqual({ kind: "other", vehicle: NET[0] });
    expect(resolvePick("bart:gone", [], NET)).toEqual({ kind: "missing", id: "bart:gone" });
    expect(resolvePick("522", TRAINS, NET)).toEqual({ kind: "train", train: TRAINS[1], net: NET[1] });
    expect(resolvePick("522", [], NET)).toEqual({ kind: "missing", id: "522" });
  });
  it("keeps the rest of the address", () => {
    expect(withPick(new URL("https://x/map/millbrae/?a=1#line"), "522")).toBe("/map/millbrae/?a=1&train=522#line");
    expect(withPick(new URL("https://x/map/?train=522"), null)).toBe("/map/");
    expect(withPick(new URL("https://x/map/?train=522&a=1"), "101")).toBe("/map/?train=101&a=1");
  });
});

describe("trains in words", () => {
  it("says where a train is", () => {
    expect(whereIs(C, { ...T, between: ["hillsdale", "belmont"], fraction: 0.4 })).toBe("between Hillsdale and Belmont");
    expect(whereIs(C, { ...T, between: ["san-francisco", "san-francisco"], fraction: 0 })).toBe("at San Francisco");
    expect(whereIs(C, { ...T, direction: "nb", between: ["california-avenue", "palo-alto"], fraction: 0.9 })).toBe("approaching Palo Alto");
    expect(whereIs(C, { ...T, direction: "nb", between: ["california-avenue", "palo-alto"], fraction: 0.85 })).toBe("between California Avenue and Palo Alto");
  });
  it("says how it is known", () => {
    expect(howKnown({ ...T, provenance: "live", asOf: iso(NOW - 40_000) }, NOW)).toBe("reported 40 seconds ago");
    expect(howKnown({ ...T, provenance: "live", asOf: iso(NOW - 1_000) }, NOW)).toBe("reported just now");
    expect(howKnown({ ...T, provenance: "live", asOf: iso(NOW - 61_000) }, NOW)).toBe("reported 1 minute ago");
    expect(howKnown({ ...T, provenance: "live", asOf: iso(NOW - 150_000) }, NOW)).toBe("reported 2 minutes ago");
    expect(howKnown({ ...T, provenance: "live", estimated: "stop-times" }, NOW)).toBe("estimated from 511’s stop times");
    expect(howKnown({ ...T, provenance: "schedule" }, NOW)).toBe("from the timetable");
    expect(howKnown({ ...T, provenance: "illustrative" }, NOW)).toBe("illustrative position");
    expect(howKnown({ ...T, provenance: "live", asOf: "" }, NOW)).toBe("reported by 511");
  });
  it("says the whole train", () => {
    expect(trainSaid(C, T, NOW)).toBe("Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago");
    expect(trainSaid(C, { ...T, train: 427, direction: "nb", between: ["belmont", "hillsdale"], service: "limited", provenance: "schedule" }, NOW)).toBe("Northbound Limited 427, between Belmont and Hillsdale, from the timetable");
  });
});

// 2026-12-26: with the 654 picked at San Francisco, Area went to San Carlos, the station nearest the map's middle.
describe("the station Area and Station go to with a train picked", () => {
  const at = (o: Partial<MapVehicle>) => stationOfPick(resolvePick("150", [{ ...T, ...o }]));
  it("is a Caltrain train's next stop, or the one it is at", () => {
    expect(at({})).toBe("belmont");
    expect(at({ between: ["san-francisco", "san-francisco"], fraction: 0 })).toBe("san-francisco");
    expect(at({ between: ["san-francisco", "22nd-street"], fraction: 0.02, runEnd: { end: "origin", station: "san-francisco" } })).toBe("san-francisco");
  });
  it("is none for nothing picked, a train that isn't here, or another system's", () => {
    expect(stationOfPick(resolvePick(null, TRAINS))).toBeUndefined();
    expect(stationOfPick(resolvePick("999", TRAINS))).toBeUndefined();
    expect(stationOfPick({ kind: "other", vehicle: { id: "bart:1" } as NetworkVehicle })).toBeUndefined();
  });
});
