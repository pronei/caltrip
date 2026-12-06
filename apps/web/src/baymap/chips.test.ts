import { describe, expect, it } from "vitest";
import type { MapVehicle } from "../map/model";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { AGEING_SECONDS, chipMode, markState, netMarkState } from "./chips";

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
