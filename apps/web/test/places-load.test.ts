// PR #102 review M3: a failed import of the query module was cached forever, so offline-then-online never recovered.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.doUnmock("@caltrip/data"); vi.resetModules(); });

describe("loadQuery", () => {
  it("forgets a failed import, so the next call tries again", async () => {
    vi.resetModules();
    vi.doMock("@caltrip/data", () => { throw new Error("Failed to fetch dynamically imported module"); });
    const { loadQuery } = await import("../src/lib/places");
    await expect(loadQuery()).rejects.toThrow();
    vi.doMock("@caltrip/data", () => ({ matchPlaces: () => [], reachOf: () => ({}), groupByReach: () => [] }));
    const q = await loadQuery();
    expect(typeof q.matchPlaces).toBe("function");
    expect(await loadQuery()).toBe(q);
  });
});

// #164: a missing stops.json, or production's old answer for it (the home page as 200 text/html), or no network at
// all, means no other agencies' stations, never no places.
describe("loadStops and loadPlaces without the stops file", () => {
  afterEach(() => vi.unstubAllGlobals());
  const html = () => new Response("<!doctype html><title>Caltrip</title>", { status: 200, headers: { "content-type": "text/html" } });

  it("a stops file that is missing, or is HTML, means no other agencies, not a failure", async () => {
    for (const res of [html, () => new Response("", { status: 404 }), () => Response.error()]) {
      vi.resetModules();
      vi.stubGlobal("fetch", vi.fn(async () => { const r = res(); if (r.type === "error") throw new TypeError("Failed to fetch"); return r; }));
      const { loadStops } = await import("../src/lib/places");
      expect(await loadStops()).toEqual([]);
    }
  });

  it("tries the stops file again after a failure", async () => {
    vi.resetModules();
    let online = false;
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (!online) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({ stops: [{ id: "bart:mlbr", name: "Millbrae", agency: "bart", lat: 37.6, lon: -122.39 }] }));
    }));
    const { loadStops } = await import("../src/lib/places");
    expect(await loadStops()).toEqual([]);
    online = true;
    expect((await loadStops()).map((s) => s.id)).toEqual(["bart:mlbr"]);
  });

  it("places load when stops can't", async () => {
    vi.resetModules();
    vi.doMock("@caltrip/data", () => ({ matchPlaces: () => [], reachOf: () => ({}), groupByReach: () => [] }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/places/places.json") return new Response(JSON.stringify({ places: [{ name: "Stanford", kind: "university", lat: 37.43, lon: -122.17 }] }));
      throw new TypeError("Failed to fetch");
    }));
    const { loadPlaces } = await import("../src/lib/places");
    const loaded = await loadPlaces();
    expect(loaded.places.length).toBeGreaterThan(0);
    expect(loaded.others).toEqual([]);
  });
});
