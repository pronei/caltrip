import { describe, expect, it, vi } from "vitest";
import { heatPoints, loadOn, parseTraffic, saveOn, startTrafficPoll, STEP_WORDS, TRAFFIC_KEY, trafficNote, type TrafficFile } from "./traffic";

const good = {
  type: "FeatureCollection",
  asOf: "2026-11-26T16:45:00Z",
  source: "tomtom",
  attribution: "© TomTom",
  features: [
    { type: "Feature", properties: { step: 1 }, geometry: { type: "MultiLineString", coordinates: [[[-122.3, 37.5], [-122.29, 37.49]]] } },
    { type: "Feature", properties: { step: 4 }, geometry: { type: "MultiLineString", coordinates: [[[-122.0, 37.56], [-122.01, 37.55]]] } },
  ],
};

describe("parseTraffic", () => {
  it("reads a good file", () => {
    const f = parseTraffic(good);
    expect(f?.source).toBe("tomtom");
    expect(f?.features.map((x) => x.properties.step)).toEqual([1, 4]);
  });
  it("is null for anything that isn't one", () => {
    expect(parseTraffic({ error: "traffic unavailable" })).toBeNull();
    expect(parseTraffic("<html>")).toBeNull();
    expect(parseTraffic(null)).toBeNull();
    expect(parseTraffic({ ...good, features: [{ ...good.features[0], properties: { step: 7 } }] })).toBeNull();
    expect(parseTraffic({ ...good, features: [{ ...good.features[0], geometry: { type: "MultiLineString", coordinates: [[["a", 1]]] } }] })).toBeNull();
    expect(parseTraffic({ ...good, source: "somewhere" })).toBeNull();
    expect(parseTraffic({ ...good, asOf: "yesterday" })).toBeNull();
  });
});

describe("trafficNote", () => {
  const file = parseTraffic(good) as TrafficFile;
  const at = Date.parse(good.asOf);
  it("says where it is from and how old", () => {
    expect(trafficNote({ kind: "on", file }, at + 20_000)).toBe("Traffic from TomTom, just now");
    expect(trafficNote({ kind: "on", file }, at + 2 * 60_000 + 5_000)).toBe("Traffic from TomTom, 2 min ago");
    expect(trafficNote({ kind: "on", file }, at + 14 * 60_000)).toBe("Traffic from TomTom, 14 min ago");
  });
  it("says a replay is illustrative", () => {
    expect(trafficNote({ kind: "on", file: { ...file, source: "replay" } }, at)).toBe("Illustrative traffic, from a recording");
  });
  it("says when it is loading or can't be had", () => {
    expect(trafficNote({ kind: "loading" }, at)).toBe("Loading traffic");
    expect(trafficNote({ kind: "unavailable" }, at)).toBe("Traffic isn't available right now");
    expect(trafficNote({ kind: "off" }, at)).toBe("");
  });
});

describe("heatPoints", () => {
  it("puts a point every 300 m along a line, weighted by its step", () => {
    // 900 m due north: 0.0080937° of latitude.
    const f: TrafficFile = {
      ...(parseTraffic(good) as TrafficFile),
      features: [{ type: "Feature", properties: { step: 3 }, geometry: { type: "MultiLineString", coordinates: [[[-122, 37.5], [-122, 37.5 + 900 / 111_195]]] } }],
    };
    const pts = heatPoints(f);
    expect(pts.features).toHaveLength(4);
    expect(pts.features.every((p) => p.properties.weight === 0.75)).toBe(true);
  });
  it("weights the steps 0.25, 0.5, 0.75, 1", () => {
    const w = heatPoints(parseTraffic(good) as TrafficFile).features.map((p) => p.properties.weight);
    expect(new Set(w)).toEqual(new Set([0.25, 1]));
  });
});

describe("the switch is kept on the device", () => {
  it("is off at first, and off when storage fails", () => {
    expect(loadOn(undefined)).toBe(false);
    expect(loadOn({ getItem: () => null })).toBe(false);
    expect(loadOn({ getItem() { throw new Error("blocked"); } })).toBe(false);
    expect(loadOn({ getItem: (k) => (k === TRAFFIC_KEY ? "junk" : null) })).toBe(false);
  });
  it("keeps on, and never throws", () => {
    const saved: Record<string, string> = {};
    const s = { setItem: (k: string, v: string) => void (saved[k] = v), removeItem: (k: string) => void delete saved[k] };
    saveOn(s, true);
    expect(loadOn({ getItem: (k) => saved[k] ?? null })).toBe(true);
    saveOn(s, false);
    expect(loadOn({ getItem: (k) => saved[k] ?? null })).toBe(false);
    expect(() => saveOn({ setItem() { throw new Error("full"); }, removeItem() { throw new Error("full"); } }, true)).not.toThrow();
    expect(() => saveOn(undefined, true)).not.toThrow();
  });
  it("names every step in words", () => {
    expect(STEP_WORDS).toEqual({ 1: "Slower than usual", 2: "Much slower", 3: "Crawling", 4: "Closed" });
  });
});

describe("startTrafficPoll", () => {
  const body = JSON.stringify(good);
  const ok = () => Promise.resolve(new Response(body, { status: 200 }));
  const flush = () => new Promise((r) => setTimeout(r, 0));

  function doc() {
    const listeners = new Set<() => void>();
    return {
      hidden: false,
      addEventListener: (_: string, f: () => void) => void listeners.add(f),
      removeEventListener: (_: string, f: () => void) => void listeners.delete(f),
      fire() { for (const f of listeners) f(); },
    };
  }

  it("asks at once, then once a minute whatever the answer", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const states: string[] = [];
    let answer: () => Promise<Response> = () => Promise.resolve(new Response('{"error":"traffic unavailable"}', { status: 503 }));
    const stop = startTrafficPoll({ url: "http://live.test/traffic", fetch: (u) => (calls.push(String(u)), answer()), onState: (s) => states.push(s.kind), acceptReplay: false, doc: doc() });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(["http://live.test/traffic"]);
    expect(states.at(-1)).toBe("unavailable");
    await vi.advanceTimersByTimeAsync(59_000);
    expect(calls).toHaveLength(1);
    answer = ok;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(calls).toHaveLength(2);
    expect(states.at(-1)).toBe("on");
    stop();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(calls).toHaveLength(2);
    vi.useRealTimers();
  });
  it("a network failure or junk says unavailable", async () => {
    const states: string[] = [];
    const stop = startTrafficPoll({ url: "u", fetch: () => Promise.reject(new TypeError("Failed to fetch")), onState: (s) => states.push(s.kind), acceptReplay: false, doc: doc() });
    await flush();
    expect(states.at(-1)).toBe("unavailable");
    stop();
    const s2: string[] = [];
    const stop2 = startTrafficPoll({ url: "u", fetch: () => Promise.resolve(new Response("<html>", { status: 200 })), onState: (s) => s2.push(s.kind), acceptReplay: false, doc: doc() });
    await flush();
    expect(s2.at(-1)).toBe("unavailable");
    stop2();
  });
  it("a built site treats a replay as unavailable; the dev server draws it", async () => {
    const replay = JSON.stringify({ ...good, source: "replay", attribution: "Illustrative" });
    for (const [acceptReplay, want] of [[false, "unavailable"], [true, "on"]] as const) {
      const states: string[] = [];
      const stop = startTrafficPoll({ url: "u", fetch: () => Promise.resolve(new Response(replay, { status: 200 })), onState: (s) => states.push(s.kind), acceptReplay, doc: doc() });
      await flush();
      expect(states.at(-1)).toBe(want);
      stop();
    }
  });
  it("stops while the page is hidden and never asks sooner than a minute after the last time", async () => {
    vi.useFakeTimers();
    const d = doc();
    let calls = 0;
    const stop = startTrafficPoll({ url: "u", fetch: () => (calls++, ok()), onState: () => {}, acceptReplay: false, doc: d });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    d.hidden = true;
    d.fire();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(calls).toBe(1);
    d.hidden = false;
    d.fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(2);
    d.hidden = true;
    d.fire();
    d.hidden = false;
    d.fire();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(3);
    stop();
    vi.useRealTimers();
  });
});
