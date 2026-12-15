import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { LngLat } from "../map/model";
import { measure } from "./along";
import { alongAt } from "./moving";
import type { SystemsOn } from "./systems";
import { metersPerPixel } from "../map/geo";
import { vehiclePaint } from "./style";
import { addTrainLayers, features, frame, FRAME_MS, frameInterval, GAP_MS, MAX_FRAME_MS, newFrameState, stepPx, TOP_SPEED, VEHICLE_LAYERS } from "./trainLayers";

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
  it("has four layers, bottom to top, and a frame of 100 ms: the picked train is the island's badge, not a layer", () => {
    expect(VEHICLE_LAYERS).toEqual(["vehicle-tails", "vehicle-halos", "vehicle-dots", "vehicle-rings"]);
    expect(vehiclePaint("light").map((l) => l.id)).toEqual([...VEHICLE_LAYERS]);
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
  it("leaves out the trains of a line switched off on its own, and keeps its system's others (WP32)", () => {
    const lines = new Map([...LINES, ["bart:green", measure(SHAPE)]]);
    const vehicles = [v("bart:1"), v("bart:2", { line: "bart:green" }), v("vta:3", { system: "vta", line: "vta:blue" })];
    const f = frame(vehicles, lines, ON, null, T, newFrameState(), false, 0, undefined, new Set(["bart:red"]));
    expect(f.drawn.map((d) => d.id)).toEqual(["bart:2", "vta:3"]);
    // Nothing off: all three, as before.
    expect(frame(vehicles, lines, ON, null, T, newFrameState(), false).drawn.map((d) => d.id)).toEqual(["bart:1", "bart:2", "vta:3"]);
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
  it("redraws only as often as a mark moves a pixel, ten a second while anything eases or rings", () => {
    // ~120 m a pixel (the Bay on a phone): a 17 m/s train crosses a pixel in 7 s. Each redraw repaints the map, which
    // without a GPU (a cheap phone, Lighthouse) is a long task; Lighthouse finds a page interactive only after 5 s
    // without one.
    expect(frameInterval(120, 17, false, false)).toBeCloseTo(7059, 0);
    // Close in: 2 m a pixel: about every 100 ms.
    expect(frameInterval(1, 17, false, false)).toBe(FRAME_MS);
    expect(frameInterval(10, 17, false, false)).toBeCloseTo(588, 0);
    expect(frameInterval(120, 17, true, false)).toBe(FRAME_MS);
    // Nothing moving, or reduced motion (marks hold still): the slowest.
    expect(frameInterval(2, 0, false, false)).toBe(MAX_FRAME_MS);
    expect(frameInterval(2, 17, false, true)).toBe(MAX_FRAME_MS);
    expect(frameInterval(1000, 1, false, false)).toBe(MAX_FRAME_MS);
  });
  it("steps two pixels in the far band: at a phone's Bay zoom even BART at full speed leaves Lighthouse its 5 quiet seconds", () => {
    expect(stepPx(8.9)).toBe(2);
    expect(stepPx(10.6)).toBe(1);
    expect(stepPx(14)).toBe(1);
    const bay = metersPerPixel(37.6, 8.9);
    expect(frameInterval(bay, TOP_SPEED.bart, false, false, stepPx(8.9))).toBeGreaterThan(6000);
  });
  it("paces frames by each system's top speed, so a late train sprinting to its stop doesn't set the pace for all", () => {
    // 1 km in 13 s (78 m/s): a light-rail train due at its next stop. It still arrives on time; it just isn't the pace.
    const sprint = v("vta:1", { system: "vta", line: "vta:blue", next: { station: "b", alongM: 5011, at: iso(T + 13_000) } });
    const f = frame([sprint, v("bart:1")], LINES, ON, null, T, newFrameState(), false);
    expect(f.fastest).toBe(TOP_SPEED.vta);
    expect(f.drawn.find((d) => d.id === "vta:1")!.alongM).toBe(4000);
    expect(frame([sprint], LINES, ON, null, T + 6500, newFrameState(), false).drawn[0].alongM).toBeCloseTo(4505.5, 0);
    for (const [id, top] of Object.entries(TOP_SPEED)) expect(top, id).toBeGreaterThanOrEqual(15), expect(top, id).toBeLessThanOrEqual(40);
  });
  it("snaps a correction smaller than snapM instead of gliding it, so a timetable re-set every 15 s doesn't animate", () => {
    const st = newFrameState();
    frame([v("bart:1", { source: "timetable" })], LINES, ON, null, T, st, false, 120);
    // The mark runs on between estimates (about 4250 m by T + 15 s).
    frame([v("bart:1", { source: "timetable" })], LINES, ON, null, T + 14_900, st, false, 120);
    // A new estimate 50 m on (under half a pixel at Bay zoom): drawn there at once, nothing animating.
    const small = frame([v("bart:1", { source: "timetable", asOf: iso(T + 15_000), alongM: 4300 })], LINES, ON, null, T + 15_000, st, false, 120);
    expect(small.animating).toBe(false);
    expect(small.drawn[0].alongM).toBeCloseTo(alongAt(v("bart:1", { asOf: iso(T + 15_000), alongM: 4300 }), T + 15_000), 3);
    frame([v("bart:1", { source: "timetable", asOf: iso(T + 15_000), alongM: 4300 })], LINES, ON, null, T + 29_900, st, false, 120);
    // 1 km off: that is seen, and it glides.
    const big = frame([v("bart:1", { source: "timetable", asOf: iso(T + 30_000), alongM: 5300 })], LINES, ON, null, T + 30_000, st, false, 120);
    expect(big.animating).toBe(true);
  });
  it("still rings and glides when the last frame was MAX_FRAME_MS ago: a quiet Bay's frames are not a jump", () => {
    expect(GAP_MS).toBeGreaterThan(MAX_FRAME_MS);
    const st = newFrameState();
    frame([v("bart:1")], LINES, ON, null, T, st, false);
    const next = frame([v("bart:1", { asOf: iso(T + MAX_FRAME_MS), alongM: 4800 })], LINES, ON, null, T + MAX_FRAME_MS, st, false);
    expect(next.rings.map((r) => r.id)).toEqual(["bart:1"]);
    expect(next.animating).toBe(true);
  });
  it("with one system on, draws each mark to the right of its own line by that line's offset, and in its colour", () => {
    // The line runs north, so its right is east: 120 m east of the centreline, the way MapLibre's line-offset goes.
    const shift = new Map([["bart:red", 120]]);
    const colors = new Map([["bart:red", "#ed1c24"]]);
    const f = frame([v("bart:1")], LINES, ON, null, T, newFrameState(), false, 0, { shiftM: shift, colors });
    const d = f.drawn[0];
    expect(d.line).toBe("bart:red");
    expect(d.color).toBe("#ed1c24");
    expect(d.at[1]).toBeCloseTo(37.5 + 4000 / 111_195, 3);
    const eastM = (d.at[0] - -122.4) * 111_195 * Math.cos((d.at[1] * Math.PI) / 180);
    expect(eastM).toBeCloseTo(120, 0);
    // The tail rides the same offset, as a property the tails layer reads.
    const tail = frame([v("bart:1")], LINES, ON, null, T + MIN, newFrameState(), false, 0, { shiftM: shift, colors, tailPx: new Map([["bart:red", 7.5]]) });
    expect(features(tail).tails.features.every((x) => x.properties.off === 7.5 && x.properties.color === "#ed1c24")).toBe(true);
    // Several systems on: no shift, no colour of its own.
    const plain = frame([v("bart:1")], LINES, ON, null, T, newFrameState(), false);
    expect(plain.drawn[0].at[0]).toBeCloseTo(-122.4, 9);
    expect(plain.drawn[0].color).toBeUndefined();
    expect(features(plain).marks.features[0].properties.color).toBeUndefined();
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

describe("the layers' timer", () => {
  /** A map with just what addTrainLayers calls, at the Bay's zoom; records paint changes. */
  function stubMap() {
    const paint: { layer: string; prop: string; at: number }[] = [];
    const sources = new Map<string, { setData(d: unknown): void }>();
    const layers = new Set<string>();
    const map = {
      addSource: (id: string) => sources.set(id, { setData: () => {} }),
      getSource: (id: string) => sources.get(id),
      addLayer: (l: { id: string }) => layers.add(l.id),
      getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
      removeLayer: (id: string) => layers.delete(id),
      removeSource: (id: string) => sources.delete(id),
      setPaintProperty: (layer: string, prop: string) => paint.push({ layer, prop, at: performance.now() }),
      getCenter: () => ({ lat: 37.6, lng: -122.3 }),
      getZoom: () => 8.9,
      on: () => {},
      off: () => {},
      getCanvas: () => ({ style: {} }),
      getCanvasContainer: () => new EventTarget(),
    };
    return { map, paint };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16));
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("a pick is drawn at once, not when a quiet Bay's next redraw is due, so the badge has its place on the next frame (#199)", () => {
    const { map, paint } = stubMap();
    const frames: number[] = [];
    const layers = addTrainLayers(map as never, { lines: LINES, theme: "light", reduced: false, clock: () => T, onPick: () => {}, onFrame: () => frames.push(performance.now()) });
    layers.set([v("bart:1")], ON, null);
    vi.advanceTimersByTime(100);
    // Zoomed out to the Bay, the next redraw is seconds away.
    const before = frames.length;
    layers.set([v("bart:1")], ON, "bart:1");
    expect(frames.length).toBe(before + 1);
    expect(layers.positions().find((d) => d.id === "bart:1")!.picked).toBe(true);
    // Nothing on the map loops: the pulse is the badge's, so no layer is repainted between redraws.
    vi.advanceTimersByTime(1000);
    expect(paint).toEqual([]);
    layers.remove();
  });
});
