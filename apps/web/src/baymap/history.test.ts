import type { TrainHistoryFile } from "@caltrip/data/live/history";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHistory, monthDay, pacificDate, resetHistory, timeliness, timelinessSaid } from "./history";

// Every figure here is made up for the test.
const span = (days: number, onTime: number, cancelled: number, medianLate: number | null) => ({ days, onTime, cancelled, medianLate });
const file: TrainHistoryFile = {
  asOf: "2026-12-08T18:00:00Z",
  source: "511",
  since: "2026-11-01",
  onTimeUnderMinutes: 6,
  trains: {
    "522": { d7: span(7, 7, 0, 0), d30: span(30, 28, 0, 1) },
    "150": { d7: span(7, 1, 0, 6), d30: span(21, 9, 0, 5) },
    "153": { d7: span(6, 5, 1, 1), d30: span(29, 24, 2, 1) },
    "424": { d7: span(2, 2, 0, 0), d30: span(2, 2, 0, 0) },
    "101": { d7: span(4, 4, 0, -1), d30: span(4, 4, 0, -2) },
    "102": { d7: span(3, 0, 3, null), d30: span(3, 0, 3, null) },
  },
};
const today = "2026-12-08";

describe("timeliness", () => {
  it("on time most days", () => {
    const w = timeliness(file, 522, "7", today);
    expect(w).toEqual({ kind: "figures", lead: "", onTime: 7, of: 7, typically: ["typically on time", "", ""] });
    expect(timelinessSaid(w, "7")).toBe("How it has run, last 7 days: on time 7 of 7 days, typically on time.");
  });

  it("usually late", () => {
    const w = timeliness(file, "150", "7", today);
    expect(w).toMatchObject({ onTime: 1, of: 7, typically: ["typically ", "6", " min late"] });
    expect(timelinessSaid(w, "7")).toBe("How it has run, last 7 days: on time 1 of 7 days, typically 6 minutes late.");
    expect(timelinessSaid(timeliness(file, "153", "7", today), "7")).toContain("typically 1 minute late");
  });

  it("cancelled days are left out of the count and said on their own", () => {
    expect(timeliness(file, "153", "7", today)).toMatchObject({ onTime: 5, of: 5, extra: "Cancelled once in these 7 days" });
    expect(timeliness(file, "153", "30", today)).toMatchObject({ onTime: 24, of: 27, extra: "Cancelled twice in these 30 days" });
    expect(timeliness(file, "102", "7", today)).toEqual({ kind: "cancelled", lead: "", extra: "Cancelled on all 3 days recorded" });
  });

  it("not enough history", () => {
    expect(timeliness(file, "424", "7", today)).toEqual({ kind: "few", extra: "Recorded on 2 days so far" });
    expect(timeliness(file, "999", "30", today)).toEqual({ kind: "few", extra: "Not recorded yet" });
    expect(timelinessSaid(timeliness(file, "424", "30", today), "30")).toBe("How it has run, last 30 days: not enough history yet. Recorded on 2 days so far.");
  });

  it("since a date, until 30 days have passed", () => {
    const young = { ...file, since: "2026-11-19" };
    expect(timeliness(young, "150", "30", today)).toMatchObject({ lead: "Since Nov 19: ", onTime: 9, of: 21 });
    expect(timeliness(young, "150", "7", today)).toMatchObject({ lead: "" });
    expect(timeliness(young, "153", "30", today)).toMatchObject({ extra: "Cancelled twice since Nov 19" });
    // Nov 9 to Dec 8 is the 30 days: from then on there is no lead.
    expect(timeliness({ ...file, since: "2026-11-10" }, "150", "30", today)).toMatchObject({ lead: "Since Nov 10: " });
    expect(timeliness({ ...file, since: "2026-11-09" }, "150", "30", today)).toMatchObject({ lead: "" });
  });

  it("early", () => {
    expect(timeliness(file, "101", "30", today)).toMatchObject({ typically: ["typically ", "2", " min early"] });
  });

  it("Pacific days and month days", () => {
    expect(pacificDate(Date.parse("2026-12-09T01:00:00Z"))).toBe("2026-12-08");
    expect(monthDay("2026-12-03")).toBe("Dec 3");
  });
});

describe("loadHistory", () => {
  afterEach(() => {
    resetHistory();
    vi.unstubAllGlobals();
  });

  it("fetches once", async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(file)));
    vi.stubGlobal("fetch", fetch);
    const [a, b] = await Promise.all([loadHistory("https://live.example", false), loadHistory("https://live.example", false)]);
    await loadHistory("https://live.example", false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("https://live.example/history/trains");
    expect(a?.trains["522"].d7.onTime).toBe(7);
    expect(b).toBe(a);
  });

  it("a built site takes no replay", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...file, source: "replay" }))));
    expect(await loadHistory("https://live.example", false)).toBeNull();
    resetHistory();
    expect((await loadHistory("https://live.example", true))?.source).toBe("replay");
  });

  it("nothing without a live service", async () => {
    expect(await loadHistory("", true)).toBeNull();
  });
});
