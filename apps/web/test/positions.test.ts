// The positions' source line, shared by the live map and Now's line at a glance (#120): three sources, one interval.
import { describe, expect, it } from "vitest";
import { positionsNote, type PositionSource } from "../src/lib/positions";

const live: PositionSource = { provenance: "live" };
const stopTimes: PositionSource = { provenance: "live", estimated: "stop-times" };
const timetable: PositionSource = { provenance: "schedule" };
const n = (k: number, p: PositionSource) => Array.from({ length: k }, () => p);

describe("positionsNote", () => {
  it("says all are from 511 when there is no rest", () => {
    expect(positionsNote(n(13, live), "511")).toEqual({ source: "live", detail: "All 13 positions are from 511, which reports them about every 5 minutes." });
  });
  it("says how many are from 511 and that the rest are estimated", () => {
    expect(positionsNote([...n(6, live), ...n(11, timetable)], "511")).toEqual({ source: "live", detail: "6 of 17 positions are from 511, which reports them about every 5 minutes; the rest are estimated from the published timetable." });
  });
  it("says the timetable when 511 has none", () => {
    expect(positionsNote(n(17, timetable), "511")).toEqual({ source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." });
  });
  it("labels a replay illustrative", () => {
    expect(positionsNote(n(13, { provenance: "illustrative" }), "replay")).toEqual({ source: "illustrative", detail: "All 13 positions are from a replayed 511 recording, on its clock." });
  });

  // #122: the live service places a train from 511's stop times when 511's position contradicts them.
  it("counts a position estimated from 511's stop times as estimated, not from 511", () => {
    expect(positionsNote([...n(12, live), stopTimes], "511").detail).toBe(
      "12 of 13 positions are from 511, which reports them about every 5 minutes; 1 is estimated from 511's stop times, which its reported position contradicted.",
    );
    expect(positionsNote([...n(10, live), stopTimes, ...n(2, timetable)], "511").detail).toBe(
      "10 of 13 positions are from 511, which reports them about every 5 minutes; 1 is estimated from 511's stop times, which its reported position contradicted; the rest are estimated from the published timetable.",
    );
    expect(positionsNote([...n(9, live), ...n(2, stopTimes)], "511").detail).toMatch(/; 2 are estimated from 511's stop times, which their reported positions contradicted\.$/);
  });
  it("still says 511 when its only positions are estimated from its stop times", () => {
    expect(positionsNote([stopTimes, ...n(12, timetable)], "511")).toEqual({
      source: "live",
      detail: "1 of 13 positions is estimated from 511's stop times, which its reported position contradicted; the rest are estimated from the published timetable.",
    });
    expect(positionsNote([stopTimes], "511").detail).toBe("The one position is estimated from 511's stop times, which its reported position contradicted.");
  });
  it("says the recording's stop times in a replay, and takes the strip's boolean", () => {
    expect(positionsNote([{ provenance: "illustrative" }, { provenance: "illustrative", estimated: true }], "replay").detail).toBe(
      "1 of 2 positions is from a replayed 511 recording, on its clock; 1 is estimated from the recording's stop times, which its reported position contradicted.",
    );
  });
});
