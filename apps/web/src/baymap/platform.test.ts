import type { LiveDeparture } from "@caltrip/data/live/browser";
import { describe, expect, it } from "vitest";
import { ARRIVING_S, DEPARTING_S, NEXT_WITHIN_MIN, bannerText, minutesAway, nextTrains, platformTrains, rowStatus, type PlatformTrain } from "./platform";

const iso = (ms: number) => new Date(ms).toISOString();
const A = Date.parse("2026-10-22T18:38:10-07:00");
const D = A + 50_000;
const NONE: ReadonlySet<string> = new Set();
const DEP: LiveDeparture = {
  train: 522, service: "express", direction: "sb", destination: "san-jose-diridon", departs: "18:38",
  scheduledAt: "2026-10-22T18:38:00-07:00", expectedAt: iso(A), arrivesAt: iso(A), leavesAt: iso(D),
  delayMinutes: 0, status: "scheduled", provenance: "live",
};
const NB: LiveDeparture = { ...DEP, train: 425, service: "limited", direction: "nb", destination: "san-francisco", expectedAt: iso(A + 20_000), arrivesAt: iso(A + 20_000), leavesAt: iso(A + 80_000) };
const at = (t: number, deps = [DEP], standing = NONE) => platformTrains(deps, t, standing, false)[0]?.kind;

describe("platformTrains", () => {
  it("names its windows once", () => { expect([ARRIVING_S, DEPARTING_S, NEXT_WITHIN_MIN]).toEqual([60, 30, 60]); });

  it("walks the three states at the seconds the design gives", () => {
    expect([A - 61_000, A - 60_000, A - 1, A, D - 1, D, D + 29_999, D + 30_000].map((t) => at(t)))
      .toEqual([undefined, "arriving", "arriving", "at-platform", "at-platform", "departing", "departing", undefined]);
  });

  it("the timetable alone never draws a train", () => {
    const sched = { ...DEP, provenance: "schedule" as const, expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined };
    for (const t of [A - 30_000, A, D + 10_000]) expect(platformTrains([sched], t, NONE, false)).toEqual([]);
  });

  it("a stale view draws none", () => { expect(platformTrains([DEP], A, NONE, true)).toEqual([]); });

  it("a stale view draws none even when the position says the train is here", () => {
    expect(platformTrains([DEP], A, new Set(["522"]), true)).toEqual([]);
  });

  it("a cancelled train is never drawn", () => {
    expect(platformTrains([{ ...DEP, status: "cancelled" }], A, new Set(["522"]), false)).toEqual([]);
  });

  it("with no arrival time it is arriving until it departs, then departing", () => {
    const d = { ...DEP, arrivesAt: undefined, expectedAt: iso(D) };
    expect([D - 60_000, D - 1, D, D + 29_999, D + 30_000].map((t) => at(t, [d]))).toEqual(["arriving", "arriving", "departing", "departing", undefined]);
  });

  it("with only expectedAt (a delay carried from another stop) the same holds", () => {
    const d = { ...DEP, arrivesAt: undefined, leavesAt: undefined, expectedAt: iso(D) };
    expect([D - 60_000, D - 1, D, D + 30_000].map((t) => at(t, [d]))).toEqual(["arriving", "arriving", "departing", undefined]);
  });

  it("a departure 511 puts before its arrival is never a negative state", () => {
    const d = { ...DEP, leavesAt: iso(A - 10_000) };
    expect([A - 60_000, A - 1, A, A + 29_999, A + 30_000].map((t) => at(t, [d]))).toEqual(["arriving", "arriving", "departing", "departing", undefined]);
  });

  it("stopped here by position wins over the times, before and after them", () => {
    for (const t of [A - 5 * 60_000, D + 5 * 60_000]) {
      expect(platformTrains([DEP], t, new Set(["522"]), false)[0]).toMatchObject({ kind: "at-platform", byPosition: true });
    }
  });

  it("is not by position when the times alone put it there", () => {
    expect(platformTrains([DEP], A, NONE, false)[0]).toMatchObject({ kind: "at-platform", byPosition: false, train: "522", service: "express", direction: "sb", arrivesAt: A, departsAt: D });
  });

  it("one train per direction, the earlier; both directions can show", () => {
    const later = { ...DEP, train: 524, expectedAt: iso(A + 30_000), arrivesAt: iso(A + 30_000), leavesAt: iso(D + 30_000) };
    const out = platformTrains([later, DEP, NB], A, NONE, false);
    expect(out.map((t) => [t.direction, t.train])).toEqual([["sb", "522"], ["nb", "425"]]);
  });

  it("a train standing by position comes before one only arriving on the same track", () => {
    const later = { ...DEP, train: 524, expectedAt: iso(A + 30_000), arrivesAt: iso(A + 30_000), leavesAt: iso(D + 30_000) };
    const out = platformTrains([DEP, later], A, new Set(["524"]), false);
    expect(out.map((t) => t.train)).toEqual(["524"]);
  });
});

describe("platformTrains, where 511's data is thin", () => {
  it("a train standing by position with no times left (511 dropped the stop) is still at the platform", () => {
    const gone = { ...DEP, expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined, status: "departed" as const };
    expect(platformTrains([gone], D + 5 * 60_000, new Set(["522"]), false)[0]).toMatchObject({ kind: "at-platform", byPosition: true });
  });
  it("a cancelled train is not drawn even when standing", () => {
    expect(platformTrains([{ ...DEP, status: "cancelled" }], A, new Set(["522"]), false)).toEqual([]);
  });
  it("at a train's first stop it is never 'Now arriving': departing after its time, at the platform only by position", () => {
    // 511's first-stop shape: no arrivesAt; expectedAt is its arrival event, a minute before leavesAt.
    const first = { ...DEP, arrivesAt: undefined, expectedAt: iso(D - 60_000) };
    const origin = new Set(["522"]);
    const kinds = [D - 2 * 60_000, D - 30_000, D, D + 29_999, D + 30_000].map((t) => platformTrains([first], t, NONE, false, origin)[0]?.kind);
    expect(kinds).toEqual([undefined, undefined, "departing", "departing", undefined]);
    expect(platformTrains([first], D - 30_000, new Set(["522"]), false, origin)[0]?.kind).toBe("at-platform");
  });
});

describe("nextTrains", () => {
  const scheduled13 = { ...NB, provenance: "schedule" as const, expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined, departs: "18:51", scheduledAt: iso(A + 13 * 60_000) };
  it("the other track shows its next train, and says when it is only scheduled", () => {
    expect(nextTrains([DEP, scheduled13], A, platformTrains([DEP], A, NONE, false))).toEqual([{ train: "425", service: "limited", direction: "nb", inMinutes: 13, live: false }]);
  });
  it("a live next train says so", () => {
    const live13 = { ...NB, expectedAt: iso(A + 13 * 60_000), arrivesAt: iso(A + 13 * 60_000), leavesAt: iso(A + 14 * 60_000) };
    expect(nextTrains([live13], A, [])).toEqual([{ train: "425", service: "limited", direction: "nb", inMinutes: 14, live: true }]);
  });
  it("counts to the departure, 511's before the timetable's, and never says 0 for a train still to leave", () => {
    expect(minutesAway({ ...DEP, leavesAt: iso(A + 6.4 * 60_000) }, A)).toBe(6);
    expect(minutesAway({ ...scheduled13, scheduledAt: iso(A + 7 * 60_000) }, A)).toBe(7);
    expect(minutesAway({ ...scheduled13, scheduledAt: iso(A + 20_000) }, A)).toBe(1);
    expect(minutesAway({ ...scheduled13, scheduledAt: iso(A - 60_000) }, A)).toBe(-1);
  });
  it("with nothing drawn each direction shows its next", () => {
    const sb20 = { ...DEP, provenance: "schedule" as const, expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined, scheduledAt: iso(A + 20 * 60_000) };
    expect(nextTrains([sb20, scheduled13], A, []).map((n) => [n.direction, n.inMinutes])).toEqual([["nb", 13], ["sb", 20]]);
  });
  it("no next train beyond an hour", () => {
    expect(nextTrains([{ ...scheduled13, scheduledAt: iso(A + 61 * 60_000) }], A, [])).toEqual([]);
  });
  it("skips cancelled and gone trains", () => {
    expect(nextTrains([{ ...scheduled13, status: "cancelled" }, { ...scheduled13, train: 427, scheduledAt: iso(A - 60_000) }], A, [])).toEqual([]);
  });
});

describe("words", () => {
  const T: PlatformTrain = { train: "522", service: "express", direction: "sb", kind: "arriving", arrivesAt: A, departsAt: D, byPosition: false };
  it("says each state in the design's words", () => {
    expect(bannerText({ ...T, kind: "arriving" }, { platform: "southbound platform" })).toBe("Now arriving · Express 522 · southbound platform");
    expect(bannerText({ ...T, kind: "at-platform", departsAt: Date.parse("2026-10-22T18:39:00-07:00") }, { platform: "southbound platform" })).toBe("At the platform · Express 522 · boards now, leaves 6:39 PM");
    expect(bannerText({ ...T, kind: "departing" }, { platform: "x", nextStop: "Mountain View" })).toBe("Now departing · Express 522 · next stop Mountain View");
    expect(bannerText({ ...T, kind: "departing" }, { platform: "x" })).toBe("Now departing · Express 522");
  });
  it("held by position past its time, it doesn't promise a departure already gone", () => {
    expect(bannerText({ ...T, kind: "at-platform", byPosition: true, departsAt: A - 60_000 }, { platform: "track 2", now: A })).toBe("At the platform · Express 522 · boards now");
  });
  it("a row says its train's state, or nothing", () => {
    expect(rowStatus(522, [{ ...T, kind: "at-platform" }])).toBe("At the platform");
    expect(rowStatus("522", [T])).toBe("Now arriving");
    expect(rowStatus(425, [T])).toBeNull();
  });
});
