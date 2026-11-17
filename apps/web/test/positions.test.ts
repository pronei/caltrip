// The positions' source line, shared by the live map and Now's line at a glance (#120): three cases, one interval.
import { describe, expect, it } from "vitest";
import { positionsNote } from "../src/lib/positions";

describe("positionsNote", () => {
  it("says all are from 511 when there is no rest", () => {
    expect(positionsNote(13, 13, "511")).toEqual({ source: "live", detail: "All 13 positions are from 511, which reports them about every 5 minutes." });
  });
  it("says how many are from 511 and that the rest are estimated", () => {
    expect(positionsNote(6, 17, "511")).toEqual({ source: "live", detail: "6 of 17 positions are from 511, which reports them about every 5 minutes; the rest are estimated from the published timetable." });
  });
  it("says the timetable when 511 has none", () => {
    expect(positionsNote(0, 17, "511")).toEqual({ source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." });
  });
  it("labels a replay illustrative", () => {
    expect(positionsNote(13, 13, "replay")).toEqual({ source: "illustrative", detail: "All 13 positions are from a replayed 511 recording, on its clock." });
  });
});
