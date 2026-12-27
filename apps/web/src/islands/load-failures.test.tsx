// @vitest-environment jsdom
// What a rider sees when a lazy chunk, a schedule file or the device's storage can't be had: a true state, never a
// page left on "Loading…" (production: "Failed to fetch dynamically imported module …/_astro/runs.*.js").
import { act } from "preact/test-utils";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanOption } from "../lib/trips";

const gone = () => { throw new TypeError("Failed to fetch dynamically imported module"); };
const stations = [{ id: "san-francisco", name: "San Francisco" }, { id: "millbrae", name: "Millbrae" }, { id: "san-jose-diridon", name: "San Jose Diridon" }];
const pair = { from: "san-francisco", to: "san-jose-diridon" };
let host: HTMLElement;
let unmount = () => {};

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => unmount());
  host.remove();
  for (const m of ["../lib/runs", "../lib/trips", "../lib/hero", "../lib/live-client", "./PlanDetail"]) vi.doUnmock(m);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  unmount = () => root.unmount();
  act(() => root.render(node));
}
const says = (text: string | RegExp) => vi.waitFor(() => expect(host.textContent).toMatch(text), { timeout: 4000 });

describe("Ride without the calendar code", () => {
  it("says so and keeps the published stops, not 'Finding train…'", async () => {
    vi.doMock("../lib/runs", gone);
    const { default: RideIsland } = await import("./RideIsland");
    await show(<RideIsland train="174" service="local" from="San Francisco" to="San Jose Diridon" runs={[]}
      stations={[{ ...stations[0]!, time: "18:00" }, { ...stations[2]!, time: "19:30" }]} />);
    await says(/Can't work out where train 174 is/);
    expect(host.textContent).not.toContain("Finding train");
    expect(host.textContent).toContain("published timetable");
    expect(host.querySelectorAll("ol li")).toHaveLength(2);
    // Where the data comes from is still said: the timetable.
    await vi.waitFor(() => expect(host.querySelector('button[aria-controls$="-panel"]')?.textContent).toMatch(/^Timetable/));
  });
});

describe("Plan without the open row's code", () => {
  it("a row opens to its published stops", async () => {
    const departsAt = Date.now() + 20 * 60_000;
    const o: PlanOption = { train: 174, service: "local", departs: "18:00", arrives: "19:30", dep: 1080, departsAt, stops: [{ id: "millbrae", time: "18:25" }, { id: "san-jose-diridon", time: "19:30" }], skipped: 0, origin: "san-francisco", terminus: "san-jose-diridon" };
    vi.doMock("./PlanDetail", gone);
    vi.doMock("../lib/trips", () => ({ planFor: async () => ({ options: [o], cadence: [], fare: "$8.25" }) }));
    const { default: PlanIsland } = await import("./PlanIsland");
    await show(<PlanIsland options={[]} cadence={[]} fixture={pair} stations={stations as never} timeZone="America/Los_Angeles" fare="" rides={[]} />);
    await says(/details didn't load/);
    expect(host.querySelector("details")!.textContent).toContain("Millbrae 6:25 PM");
  });
});

describe("a station's board without its schedule file", () => {
  it("says it can't load, not 'Loading departures…'", async () => {
    const { default: StationBoardIsland } = await import("./StationBoardIsland");
    const panel = (id: "nb" | "sb") => ({ id, label: id, rows: [], empty: { title: "None", body: "" } });
    await show(<StationBoardIsland stationId="millbrae" initial="nb" names={{}} panels={[panel("nb"), panel("sb")]} />);
    await says(/Can't load this station's timetable/);
    expect(fetch).toHaveBeenCalledWith("/schedule/millbrae.json");
  });
});

describe("Now with storage blocked", () => {
  it("goes on to load the default trip, and Remind me doesn't throw", async () => {
    const blocked = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    const loadOrigin = vi.fn(async () => ({ src: {}, fares: {} }));
    vi.doMock("../lib/trips", () => ({ loadOrigin }));
    const now = Date.now();
    vi.doMock("../lib/hero", () => ({
      heroAt: () => ({ trip: { from: "San Francisco", to: "San Jose Diridon", train: "174", service: "local", departs: "18:00", arrives: "19:30", source: "schedule", stops: [] }, departsAt: now + 600_000, scheduledAt: new Date(now + 600_000).toISOString() }),
      withLive: (h: unknown) => h, tipFor: () => null, routeStatus: () => null,
    }));
    const { default: SavedTripIsland } = await import("./SavedTripIsland");
    await show(<SavedTripIsland saved={pair} stations={stations as never} rides={[174]} />);
    await says(/See the 174 on the map/);
    expect(loadOrigin).toHaveBeenCalledWith("san-francisco");
    const remind = [...host.querySelectorAll("button")].find((b) => /remind/i.test(b.textContent!))!;
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => { e.preventDefault(); errors.push(e.error); };
    addEventListener("error", onError);
    Object.assign(URL, { createObjectURL: () => "blob:ics", revokeObjectURL: () => {} }); // jsdom has neither
    // jsdom has no push, so there is no reminder to set: the calendar file instead.
    expect(remind.textContent).toContain("Can't remind here");
    act(() => remind.click());
    await vi.waitFor(() => { act(() => {}); expect(host.querySelector("a[download]")?.getAttribute("download")).toBe("caltrip-train-174.ics"); });
    removeEventListener("error", onError);
    expect(errors).toEqual([]);
  });
});

describe("live data without the client's code", () => {
  const view = { source: "511", stale: false, asOf: "2026-12-01T17:51:00-08:00", alerts: [] };
  async function probe() {
    const { useLive } = await import("../lib/live");
    return function Probe({ topic }: { topic: string }) {
      const l = useLive(topic);
      return <p>{l ? `${l.status} ${l.cached} ${l.stale} ${l.view ? "copy" : "nothing"}` : "waiting"}</p>;
    };
  }
  it("shows this device's last copy, stale", async () => {
    localStorage.setItem("caltrip.live.alerts", JSON.stringify({ view, savedAt: Date.now() }));
    vi.doMock("../lib/live-client", gone);
    const Probe = await probe();
    await show(<Probe topic="alerts" />);
    await says("fallback true true copy");
  });
  it("without a copy says nothing is there, and a later island tries again", async () => {
    vi.doMock("../lib/live-client", gone);
    const Probe = await probe();
    await show(<Probe key="a" topic="alerts" />);
    await says("fallback false true nothing");
    const state = { status: "live", view, asOf: view.asOf, stale: false, source: "511", lastEventId: null, clockOffsetMs: 0 };
    vi.doMock("../lib/live-client", () => ({ subscribe: () => ({ getSnapshot: () => state, listen: () => () => {}, close() {} }) }));
    const { createRoot } = await import("react-dom/client");
    const second = document.createElement("div");
    const root = createRoot(second);
    act(() => root.render(<Probe topic="alerts" />));
    await vi.waitFor(() => expect(second.textContent).toBe("live false false copy"));
    act(() => root.unmount());
  });
});
