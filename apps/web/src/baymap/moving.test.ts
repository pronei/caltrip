import { describe, expect, it } from "vitest";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { alongAt, corrected, CORRECT_MS, haloAt, HALO_CAP_S, isFresh, speedAt, tailAt, TAIL_S } from "./moving";

const MIN = 60_000;
const T = Date.parse("2026-11-26T18:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
// 4,000 m along at T; left the stop at 0 m at T−4 min; due at 10,000 m at T+6 min.
const V: NetworkVehicle = {
  id: "bart:1",
  system: "bart",
  line: "bart:red",
  alongM: 4000,
  asOf: iso(T),
  source: "reported",
  prev: { station: "a", alongM: 0, at: iso(T - 4 * MIN) },
  next: { station: "b", alongM: 10000, at: iso(T + 6 * MIN) },
  provenance: "live",
};

describe("where a train is between reports", () => {
  it("start constants", () => {
    expect([HALO_CAP_S, TAIL_S, CORRECT_MS]).toEqual([180, 30, 600]);
  });
  it("moves toward its next stop to arrive on time", () => {
    expect(alongAt(V, T + 3 * MIN)).toBeCloseTo(7000, 0);
    expect(alongAt(V, T)).toBe(4000);
  });
  it("never passes its next stop", () => {
    expect(alongAt(V, T + 6 * MIN)).toBe(10000);
    expect(alongAt(V, T + 20 * MIN)).toBe(10000);
    expect(speedAt(V, T + 20 * MIN)).toBe(0);
  });
  it("a clock before the report draws it where it was reported", () => {
    expect(alongAt(V, T - 30_000)).toBe(4000);
  });
  it("runs backward along the line when the next stop is behind it", () => {
    const r = { ...V, reverse: true, alongM: 6000, prev: { station: "c", alongM: 9000, at: iso(T - MIN) }, next: { station: "a", alongM: 0, at: iso(T + 6 * MIN) } };
    expect(alongAt(r, T + 3 * MIN)).toBeCloseTo(3000, 0);
    const [from, to] = tailAt(r, T + 3 * MIN)!;
    expect(to).toBeCloseTo(3000, 0);
    expect(from - to).toBeCloseTo(500, 0);
  });
  it("standing, or with no next stop, it stays", () => {
    expect(alongAt({ ...V, standing: "millbrae" }, T + MIN)).toBe(4000);
    expect(alongAt({ ...V, next: undefined }, T + MIN)).toBe(4000);
    expect(speedAt({ ...V, standing: "millbrae" }, T + MIN)).toBe(0);
  });
  it("a next stop whose time is before the report (a late train) stays put, not NaN", () => {
    const late = { ...V, next: { ...V.next!, at: iso(T - MIN) } };
    expect(alongAt(late, T + MIN)).toBe(4000);
    expect(speedAt(late, T + MIN)).toBe(0);
  });
  it("an unreadable time stays put, not NaN", () => {
    expect(alongAt({ ...V, asOf: "nonsense" }, T + MIN)).toBe(4000);
  });
  it("the tail is the last 30 seconds of travel, behind the mark", () => {
    // 6,000 m in 360 s is 16.67 m/s: 500 m in 30 s
    const [from, to] = tailAt(V, T + 3 * MIN)!;
    expect(to).toBeCloseTo(7000, 0);
    expect(to - from).toBeCloseTo(500, 0);
  });
  it("no tail when standing, crawling, or not yet seen to pass a stop", () => {
    expect(tailAt({ ...V, standing: "x" }, T)).toBeNull();
    expect(tailAt({ ...V, prev: undefined }, T + MIN)).toBeNull();
    expect(tailAt({ ...V, next: { ...V.next!, at: iso(T + 10 * 3600_000) } }, T + MIN)).toBeNull(); // 0.17 m/s
    expect(tailAt(V, T + 20 * MIN)).toBeNull(); // waiting at its next stop
  });
  it("the tail never starts before where the train was last seen to be", () => {
    expect(tailAt(V, T + 5_000)![0]).toBeGreaterThanOrEqual(4000 - 1); // 5 s after the report, the tail is 5 s long
  });
  it("the halo widens with age to a cap at 3 minutes", () => {
    expect([0, 90_000, 180_000, 600_000].map((d) => haloAt(V, T + d))).toEqual([0, 0.5, 1, 1]);
    expect(haloAt({ ...V, source: "estimated" }, T)).toBe(1);
    expect(haloAt(V, T - 5_000)).toBe(0);
  });
  it("a correction glides for at most 600 ms, and jumps under reduced motion", () => {
    expect(corrected(1000, 1300, 0, false)).toBe(1000);
    const mid = corrected(1000, 1300, 300, false);
    expect(mid).toBeGreaterThan(1000);
    expect(mid).toBeLessThan(1300);
    expect(corrected(1000, 1300, 600, false)).toBe(1300);
    expect(corrected(1000, 1300, 5000, false)).toBe(1300);
    expect(corrected(1000, 1300, 100, true)).toBe(1300);
  });
  it("a correction of more than 2 km jumps: that is a return from a hidden tab, not a train moving", () => {
    expect(corrected(1000, 9000, 100, false)).toBe(9000);
  });
  it("the ring fires once per new report, only for a reported place, only while it is new", () => {
    expect(isFresh(V, undefined, T + 2_000)).toBe(true);
    expect(isFresh(V, V.asOf, T + 2_000)).toBe(false);
    expect(isFresh(V, iso(T + MIN), T + 2_000)).toBe(false); // an older report arriving late
    expect(isFresh(V, undefined, T + 10 * MIN)).toBe(false); // back from a hidden tab
    expect(isFresh({ ...V, source: "estimated" }, undefined, T)).toBe(false);
  });
});
