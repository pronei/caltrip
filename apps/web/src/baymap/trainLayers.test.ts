import { describe, expect, it } from "vitest";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { LngLat } from "../map/model";
import { measure } from "./along";
import { alongAt } from "./moving";
import type { SystemsOn } from "./systems";
import { frame, FRAME_MS, frameInterval, MAX_FRAME_MS, newFrameState, VEHICLE_LAYERS } from "./trainLayers";

const MIN = 60_000;
const T = Date.parse("2026-11-26T18:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const ON: SystemsOn = { caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false };
// A straight line north, about 22 km.
const SHAPE: LngLat[] = [[-122.4, 37.5], [-122.4, 37.6], [-122.4, 37.7]];
const LINES = new Map([["bart:red", measure(SHAPE)], ["vta:blue", measure(SHAPE)], ["caltrain", measure(SHAPE)]]);

const v = (id: string, o: Partial<NetworkVehicle> = {}): NetworkVehicle => ({
  id,
  system: "bart",
  line: "bart:red",
  alongM: 4000,
  asOf: iso(T),
  source: "reported",
  prev: { station: "a", alongM: 0, at: iso(T - 4 * MIN) },
  next: { station: "b", alongM: 10000, at: iso(T + 6 * MIN) },
  provenance: "live",
  ...o,
});

describe("one frame of trains", () => {
  it("has five layers, bottom to top, and a frame of 100 ms", () => {
    expect(VEHICLE_LAYERS).toEqual(["vehicle-tails", "vehicle-halos", "vehicle-dots", "vehicle-rings", "vehicle-picked"]);
    expect(FRAME_MS).toBe(100);
  });
  it("places each vehicle on its line and leaves out lines the page doesn't have", () => {
    const f = frame([v("bart:1"), v("vta:2", { system: "vta", line: "vta:blue" }), v("bart:3", { line: "bart:gone" })], LINES, ON, null, T + MIN, newFrameState(), false);
    expect(f.drawn.map((d) => d.id)).toEqual(["bart:1", "vta:2"]);
    expect(f.drawn[0].alongM).toBeCloseTo(5000, 0);
    expect(f.drawn[0].at[0]).toBeCloseTo(-122.4, 6);
    expect(f.drawn[0].at[1]).toBeGreaterThan(37.5);
  });
  it("leaves out systems that are switched off", () => {
    const f = frame([v("bart:1"), v("vta:2", { system: "vta", line: "vta:blue" })], LINES, { ...ON, bart: false }, null, T, newFrameState(), false);
    expect(f.drawn.map((d) => d.id)).toEqual(["vta:2"]);
  });
  it("a new report starts one ring and it is gone after 1.4 s", () => {
    const st = newFrameState();
    frame([v("bart:1")], LINES, ON, null, T + 1000, st, false);
    const next = v("bart:1", { asOf: iso(T + 1500), alongM: 4100 });
    const r0 = frame([next], LINES, ON, null, T + 1500, st, false).rings;
    const r1 = frame([next], LINES, ON, null, T + 1500 + 700, st, false).rings;
    const r2 = frame([next], LINES, ON, null, T + 1500 + 1500, st, false).rings;
    expect(r0.map((r) => r.t)).toEqual([0]);
    expect(r1[0].t).toBeCloseTo(0.5, 6);
    expect(r2).toEqual([]);
  });
  it("the first frame on a page starts no rings", () => {
    expect(frame([v("bart:1", { asOf: iso(T + 1000) })], LINES, ON, null, T + 2000, newFrameState(), false).rings).toEqual([]);
  });
  it("returning from a hidden tab starts no rings and jumps every mark", () => {
    const st = newFrameState();
    frame([v("bart:1"), v("bart:2", { alongM: 1000 })], LINES, ON, null, T, st, false);
    const back = [v("bart:1", { asOf: iso(T + 10 * MIN - 2000), alongM: 9000, next: { station: "c", alongM: 15000, at: iso(T + 20 * MIN) } }), v("bart:2", { alongM: 6000, asOf: iso(T + 10 * MIN - 1000) })];
    const f = frame(back, LINES, ON, null, T + 10 * MIN, st, false);
    expect(f.rings).toEqual([]);
    for (const d of f.drawn) expect(d.alongM).toBeCloseTo(alongAt(back.find((b) => b.id === d.id)!, T + 10 * MIN), 6);
  });
  it("a frame flagged as a jump (the tab came back) eases nothing, even a short gap", () => {
    const st = newFrameState();
    frame([v("bart:1")], LINES, ON, null, T, st, false);
    st.jump = true;
    const moved = v("bart:1", { asOf: iso(T + 50), alongM: 4300 });
    const f = frame([moved], LINES, ON, null, T + 100, st, false);
    expect(f.drawn[0].alongM).toBeCloseTo(alongAt(moved, T + 100), 6);
    expect(f.rings).toEqual([]);
  });
  it("after coming back, reports that arrive within the quiet window ring for nobody and ease nothing", () => {
    const st = newFrameState();
    frame([v("bart:1")], LINES, ON, null, T, st, false);
    // The tab came back at T + 10 min: the jump frame runs on the old list, then the stream reconnects 2 s later.
    st.jump = true;
    st.quietUntil = T + 10 * MIN + 5000;
    frame([v("bart:1")], LINES, ON, null, T + 10 * MIN, st, false);
    const fresh = v("bart:1", { asOf: iso(T + 10 * MIN + 1500), alongM: 9000, next: { station: "c", alongM: 15000, at: iso(T + 20 * MIN) } });
    const f = frame([fresh], LINES, ON, null, T + 10 * MIN + 2000, st, false);
    expect(f.rings).toEqual([]);
    expect(f.drawn[0].alongM).toBeCloseTo(alongAt(fresh, T + 10 * MIN + 2000), 6);
    // After the window, a new report rings again.
    const later = v("bart:1", { asOf: iso(T + 10 * MIN + 6500), alongM: 9100, next: fresh.next });
    expect(frame([later], LINES, ON, null, T + 10 * MIN + 6600, st, false).rings).toHaveLength(1);
  });
  it("a correction eases from where the mark was drawn", () => {
    const st = newFrameState();
    const a = frame([v("bart:1")], LINES, ON, null, T, st, false).drawn[0].alongM;
    const moved = v("bart:1", { asOf: iso(T + 100), alongM: 4300 });
    frame([moved], LINES, ON, null, T + 100, st, false);
    const mid = frame([moved], LINES, ON, null, T + 400, st, false).drawn[0].alongM;
    const end = frame([moved], LINES, ON, null, T + 800, st, false).drawn[0].alongM;
    expect(a).toBe(4000);
    expect(mid).toBeGreaterThan(4000);
    expect(mid).toBeLessThan(alongAt(moved, T + 400));
    expect(end).toBeCloseTo(alongAt(moved, T + 800), 6);
  });
  it("reduced motion: no rings, no easing, and marks hold still between reports", () => {
    const st = newFrameState();
    frame([v("bart:1")], LINES, ON, null, T, st, true);
    const moved = v("bart:1", { asOf: iso(T + 100), alongM: 4300 });
    const f = frame([moved], LINES, ON, null, T + 200, st, true);
    expect(f.rings).toEqual([]);
    const held = f.drawn[0].alongM;
    expect(held).toBeCloseTo(alongAt(moved, T + 200), 6);
    expect(frame([moved], LINES, ON, null, T + 3200, st, true).drawn[0].alongM).toBe(held);
  });
  it("a standing train has no tail; a moving one has one ending at the mark", () => {
    const st = newFrameState();
    const f = frame([v("bart:1"), v("bart:2", { standing: "b", alongM: 10000 })], LINES, ON, null, T + MIN, st, false);
    expect(f.tails.map((t) => t.id)).toEqual(["bart:1"]);
    const tail = f.tails[0].line;
    expect(tail.length).toBeGreaterThanOrEqual(2);
    expect(tail.at(-1)![1]).toBeCloseTo(f.drawn[0].at[1], 9);
    expect(tail[0][1]).toBeLessThan(tail.at(-1)![1]);
    expect(f.drawn.find((d) => d.id === "bart:2")!.standing).toBe(true);
  });
  it("the picked vehicle is flagged, whatever its system", () => {
    const f = frame([v("bart:1"), v("522", { system: "caltrain", line: "caltrain" })], LINES, ON, "bart:1", T, newFrameState(), false);
    expect(f.drawn.filter((d) => d.picked).map((d) => d.id)).toEqual(["bart:1"]);
    expect(frame([v("522", { system: "caltrain", line: "caltrain" })], LINES, ON, "522", T, newFrameState(), false).drawn[0].picked).toBe(true);
  });
  it("forgets vehicles that are gone", () => {
    const st = newFrameState();
    frame([v("bart:1"), v("bart:2")], LINES, ON, null, T, st, false);
    frame([v("bart:1")], LINES, ON, null, T + 100, st, false);
    expect(st.per.has("bart:2")).toBe(false);
  });
  it("says when something is easing or ringing, and how fast the fastest mark moves", () => {
    const st = newFrameState();
    const quiet = frame([v("bart:1")], LINES, ON, null, T, st, false);
    expect(quiet.animating).toBe(false);
    expect(quiet.fastest).toBeCloseTo(6000 / 360, 3);
    const moved = v("bart:1", { asOf: iso(T + 100), alongM: 4300 });
    expect(frame([moved], LINES, ON, null, T + 200, st, false).animating).toBe(true);
    expect(frame([v("bart:2", { standing: "b" })], LINES, ON, null, T, newFrameState(), false).fastest).toBe(0);
  });
  it("redraws only as often as a mark moves half a pixel, ten a second while anything eases or rings", () => {
    // Bay zoom: ~120 m a pixel; a 17 m/s train moves half a pixel in 3.6 s, so once a second.
    expect(frameInterval(120, 17, false, false)).toBe(MAX_FRAME_MS);
    // Close in: 2 m a pixel: every 100 ms.
    expect(frameInterval(2, 17, false, false)).toBe(FRAME_MS);
    expect(frameInterval(10, 17, false, false)).toBeCloseTo(294, 0);
    expect(frameInterval(120, 17, true, false)).toBe(FRAME_MS);
    // Nothing moving, or reduced motion (marks hold still): the slowest.
    expect(frameInterval(2, 0, false, false)).toBe(MAX_FRAME_MS);
    expect(frameInterval(2, 17, false, true)).toBe(MAX_FRAME_MS);
  });
  it("300 vehicles take under 4 ms a frame", () => {
    const many = Array.from({ length: 300 }, (_, i) => v(`bart:${i}`, { alongM: (i * 61) % 9000, asOf: iso(T + (i % 7) * 1000) }));
    const st = newFrameState();
    const times: number[] = [];
    for (let k = 0; k < 50; k++) {
      const t0 = performance.now();
      frame(many, LINES, ON, "bart:4", T + 10_000 + k * FRAME_MS, st, false);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[25]).toBeLessThan(4);
  });
});
