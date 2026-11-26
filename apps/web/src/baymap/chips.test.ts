import { describe, expect, it } from "vitest";
import type { MapVehicle } from "../map/model";
import { AGEING_SECONDS, chipMode, markState } from "./chips";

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
  it("tells reported, ageing, estimated, timetable and picked apart", () => {
    expect(markState(T, NOW, false)).toBe("reported");
    expect(markState({ ...T, asOf: new Date(NOW - (AGEING_SECONDS + 1) * 1000).toISOString() }, NOW, false)).toBe("ageing");
    expect(markState({ ...T, estimated: "stop-times" }, NOW, false)).toBe("estimated");
    expect(markState({ ...T, provenance: "schedule" }, NOW, false)).toBe("timetable");
    expect(markState({ ...T, provenance: "schedule" }, NOW, true)).toBe("picked");
  });
});
