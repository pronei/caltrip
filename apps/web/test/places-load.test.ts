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
