// The positions' source line, shared by the live map and Now's line at a glance (#120): three sources, one interval.
import { describe, expect, it } from "vitest";
import type { Heard } from "../src/lib/heard";
import { positionsNote, reportInterval, type PositionSource } from "../src/lib/positions";

const live: PositionSource = { provenance: "live" };
const stopTimes: PositionSource = { provenance: "live", estimated: "stop-times" };
const timetable: PositionSource = { provenance: "schedule" };
const n = (k: number, p: PositionSource) => Array.from({ length: k }, () => p);

describe("positionsNote", () => {
  it("says all are from 511 when there is no rest", () => {
    expect(positionsNote(n(13, live), "511", 60)).toEqual({ source: "live", detail: "All 13 positions are from 511, which reports them about every minute." });
  });
  it("says how many are from 511 and that the rest are estimated", () => {
    expect(positionsNote([...n(6, live), ...n(11, timetable)], "511", 60)).toEqual({ source: "live", detail: "6 of 17 positions are from 511, which reports them about every minute; the rest are estimated from the published timetable." });
  });
  it("says the timetable when 511 has none", () => {
    expect(positionsNote(n(17, timetable), "511", undefined, "answered")).toEqual({ source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." });
  });
  // #240: "511 has none right now" is a statement about 511; it is made only once 511 has answered with a current view.
  it("says 511 has none only once it has answered; before then, nothing about 511's positions", () => {
    const said = (heard?: Heard) => positionsNote(n(17, timetable), "511", undefined, heard);
    for (const heard of ["waiting", "unheard"] as const) {
      expect(said(heard), heard).toEqual({ source: "schedule", detail: "Train positions are estimated from the published timetable; live positions from 511 haven't reached the page yet." });
    }
    // Not "511 had none": a stale feed's positions are left out of the view whatever its last report held.
    expect(said("stale").detail).toBe("Train positions are estimated from the published timetable; 511's live positions aren't current.");
    expect(said("stale").detail).not.toContain("had none");
    // No live service on the page, or a caller that doesn't say: the timetable alone.
    for (const heard of ["none", undefined] as const) expect(said(heard).detail, String(heard)).toBe("Train positions are estimated from the published timetable.");
    expect(positionsNote(n(3, timetable), "replay", undefined, "answered").detail).toBe("Train positions are estimated from the published timetable; the replayed 511 recording has none at this point.");
  });
  // #234: the map sets aside a view more than 10 minutes behind its clock and draws the timetable.
  it("says 511's last report is too old to use once the map has set it aside", () => {
    expect(positionsNote(n(17, timetable), "511", undefined, "old")).toEqual({ source: "schedule", detail: "Train positions are estimated from the published timetable; 511's last report is more than 10 minutes old, so it isn't used." });
  });
  it("what was heard changes nothing once some positions are 511's", () => {
    for (const heard of ["waiting", "unheard", "answered", "stale", "none"] as const) {
      expect(positionsNote(n(3, live), "511", 60, heard).detail, heard).toBe("All 3 positions are from 511, which reports them about every minute.");
    }
  });
  it("labels a replay illustrative", () => {
    expect(positionsNote(n(13, { provenance: "illustrative" }), "replay")).toEqual({ source: "illustrative", detail: "All 13 positions are from a replayed 511 recording, on its clock." });
  });

  // #122: the live service places a train from 511's stop times when 511's position contradicts them.
  it("counts a position estimated from 511's stop times as estimated, not from 511", () => {
    expect(positionsNote([...n(12, live), stopTimes], "511", 60).detail).toBe(
      "12 of 13 positions are from 511, which reports them about every minute; 1 is estimated from 511's stop times, which its reported position contradicted.",
    );
    expect(positionsNote([...n(10, live), stopTimes, ...n(2, timetable)], "511", 60).detail).toBe(
      "10 of 13 positions are from 511, which reports them about every minute; 1 is estimated from 511's stop times, which its reported position contradicted; the rest are estimated from the published timetable.",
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

// #161: how often positions are fetched depends on how many keys the service has; it says, and the note follows.
describe("positionsNote with the service's interval", () => {
  const said = (s: number) => positionsNote(n(3, live), "511", s).detail;
  it("words the interval it is given", () => {
    expect(said(30)).toBe("All 3 positions are from 511, which reports them about every 30 seconds.");
    expect(said(60)).toBe("All 3 positions are from 511, which reports them about every minute.");
    expect(said(79)).toBe("All 3 positions are from 511, which reports them about every minute.");
    expect(said(169)).toBe("All 3 positions are from 511, which reports them about every 3 minutes.");
  });
  it("rounds seconds to five", () => {
    expect(said(22)).toMatch(/about every 20 seconds\.$/);
  });
  // #219: Now's vehicles view has no interval, and "about every minute" is the three-key figure; one key is ~169 s.
  it("without an interval, says what is true for any number of keys, never the three-key figure", () => {
    expect(positionsNote(n(3, live), "511").detail).toBe("All 3 positions are from 511, which reports them every minute or so, and sometimes less often.");
    expect(positionsNote(n(3, live), "511").detail).not.toMatch(/about every minute/);
    expect(reportInterval(undefined)).toBe("every minute or so, and sometimes less often");
    expect(reportInterval(Number.NaN)).toBe("every minute or so, and sometimes less often");
    // With one, the figure it is.
    expect(reportInterval(169)).toBe("about every 3 minutes");
  });
});
