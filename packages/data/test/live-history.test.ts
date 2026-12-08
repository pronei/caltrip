import { describe, expect, it, vi } from "vitest";
import { fetchTrainHistory, parseTrainHistory } from "../src/live/history.ts";

// The figures are made up for the test.
const body = {
  asOf: "2026-12-08T18:00:00Z",
  source: "511",
  since: "2026-12-03",
  onTimeUnderMinutes: 6,
  trains: {
    "522": { d7: { days: 5, onTime: 4, cancelled: 0, medianLate: 2 }, d30: { days: 5, onTime: 4, cancelled: 0, medianLate: 2 } },
    "bad": { d7: { days: "5" } },
  },
};

describe("the history file", () => {
  it("reads the service's file and leaves out what doesn't read", () => {
    const f = parseTrainHistory(body);
    expect(f?.since).toBe("2026-12-03");
    expect(Object.keys(f!.trains)).toEqual(["522"]);
    expect(parseTrainHistory({ ...body, source: "fixture" })).toBeNull();
    expect(parseTrainHistory(null)).toBeNull();
  });

  it("fetches /history/trains, and a replay's only when asked", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body)));
    expect((await fetchTrainHistory({ baseUrl: "https://live.example/", fetch }))?.trains["522"]?.d7.onTime).toBe(4);
    expect(fetch).toHaveBeenCalledWith("https://live.example/history/trains", expect.anything());
    const replay = vi.fn(async () => new Response(JSON.stringify({ ...body, source: "replay" })));
    expect(await fetchTrainHistory({ baseUrl: "https://live.example", fetch: replay })).toBeNull();
    expect(await fetchTrainHistory({ baseUrl: "https://live.example", fetch: replay, acceptReplay: true })).not.toBeNull();
  });

  it("null when the service can't be had", async () => {
    expect(await fetchTrainHistory({ baseUrl: "https://live.example", fetch: vi.fn(async () => new Response("", { status: 503 })) })).toBeNull();
    expect(await fetchTrainHistory({ baseUrl: "https://live.example", fetch: vi.fn(async () => Promise.reject(new Error("offline"))) })).toBeNull();
  });
});
