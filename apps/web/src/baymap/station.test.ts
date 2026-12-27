// @vitest-environment jsdom
import type { LiveDeparture, NetworkView, StationView as LiveStationView } from "@caltrip/data/live/browser";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCorridor } from "../map/corridor";
import type { MapDeparture } from "../map/model";
import { mapStations } from "../map/server";

const state = vi.hoisted(() => ({ now: 0, station: null as unknown, network: null as unknown, failed: false, heard: "answered" }));
vi.mock("../lib/live", () => ({
  useLive: (topic: string | null) => (topic === "network" ? state.network : topic ? state.station : null),
  useNow: () => new Date(state.now),
  heardFrom: () => state.heard,
}));
vi.mock("./timetable", () => ({ useTimetable: () => ({ timetable: null, failed: state.failed }) }));
const { StationView } = await import("./station");

const corridor = createCorridor(mapStations());
const iso = (ms: number) => new Date(ms).toISOString();
const A = Date.parse("2026-10-22T18:38:10-07:00");
const D = A + 50_000;
const DEP: LiveDeparture = {
  train: 522, service: "express", direction: "sb", destination: "san-jose-diridon", departs: "18:38",
  scheduledAt: "2026-10-22T18:38:00-07:00", expectedAt: iso(A), arrivesAt: iso(A), leavesAt: iso(D), delayMinutes: 0, status: "scheduled", provenance: "live",
};
const NB: LiveDeparture = { ...DEP, train: 425, service: "limited", direction: "nb", destination: "san-francisco", departs: "18:51", scheduledAt: iso(A + 13 * 60_000), expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined, delayMinutes: undefined, provenance: "schedule" };
const live = (departures: LiveDeparture[], stale = false, more: Record<string, unknown> = {}) => ({
  view: { source: "511", stale, asOf: iso(A - 20_000), station: "palo-alto", departures, alerts: [], ...more } as unknown as LiveStationView,
  stale, asOf: A - 20_000, source: "511", cached: false, offsetMs: 0, status: "live",
});
const network = (standing: string | undefined, stale = false) => ({
  view: { source: "511", stale, everySeconds: 30, systems: [], vehicles: [{ id: "522", system: "caltrain", line: "caltrain", alongM: 0, asOf: iso(A), source: "reported", standing, provenance: "live" }] } as unknown as NetworkView,
  stale, asOf: A, source: "511", cached: false, offsetMs: 0,
});

const render = (board?: MapDeparture[]) => {
  const station = corridor.station("palo-alto")!;
  const html = renderToString(createElement(StationView, {
    station, corridor, first: { now: null, vehicles: [], board }, notices: [], timetableUrl: "/map/timetable.json", trains: [], sheet: { height: "half" as never, onHeightChange: () => {} },
  }));
  return new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
};
const drawn = (d: Document) => [...d.querySelectorAll("[data-train]")].map((t) => [t.getAttribute("data-train"), t.getAttribute("data-status")]);
const banners = (d: Document) => d.querySelector('[role="status"]')?.textContent ?? "";

beforeEach(() => {
  state.now = A - 30_000;
  state.station = live([DEP, NB]);
  state.network = null;
  state.failed = false;
  state.heard = "answered";
});

describe("the Station view", () => {
  it("an arriving train is on the plan with its banner, and its row says Now arriving", () => {
    const d = render();
    expect(drawn(d)).toContainEqual(["522", "arriving"]);
    expect(banners(d)).toContain("Now arriving · Express 522 · southbound platform");
    const row = d.querySelector('[data-row="522"]');
    expect(row?.textContent).toContain("Now arriving");
  });

  it("walks the train through at the page's clock", () => {
    state.now = A + 10_000;
    expect(banners(render())).toContain("At the platform · Express 522 · boards now, leaves 6:39 PM");
    state.now = D + 10_000;
    expect(banners(render())).toMatch(/^Now departing · Express 522/);
    state.now = D + 31_000;
    const d = render();
    expect(drawn(d).filter(([, s]) => s !== "next")).toEqual([]);
    expect(banners(d)).toBe("");
  });

  it("with only scheduled departures there is no train and no banner, and the next train is outlined", () => {
    state.station = live([{ ...DEP, provenance: "schedule", expectedAt: undefined, arrivesAt: undefined, leavesAt: undefined }, NB]);
    state.now = A;
    const d = render();
    expect(drawn(d)).toEqual([["425", "next"]]);
    expect(banners(d)).toBe("");
    expect(d.querySelector('[data-train="425"]')?.textContent).toContain("in 13 min, scheduled");
  });

  // San Carlos, 2026-12-26: the plan said the 650 was "in 6 min" (511's arrival), the list beside it "in 7 min" (the timetable).
  it("the plan and the list say the same minutes for the next train, 511's or the timetable's", () => {
    const board: MapDeparture[] = [{ train: 425, service: "limited", departs: "18:51", status: "scheduled", provenance: "schedule", direction: "nb", destination: "San Francisco" }];
    const said = (d: Document) => [d.querySelector('[data-train="425"]'), d.querySelector('[data-row="425"]')].map((el) => /in (\d+) min/.exec(el?.textContent ?? "")?.[1]);
    state.now = A;
    state.station = live([{ ...NB, provenance: "live", expectedAt: iso(A + 6 * 60_000), arrivesAt: iso(A + 6 * 60_000), leavesAt: iso(A + 6.8 * 60_000), delayMinutes: 0 }]);
    let d = render(board);
    expect(said(d)).toEqual(["7", "7"]);
    expect(d.body.textContent).toContain("delays and minutes are live from 511");
    state.station = live([NB]);
    d = render(board);
    expect(said(d)).toEqual(["13", "13"]);
    expect(d.body.textContent).not.toContain("delays and minutes are live");
    // A stale view gives the list nothing.
    state.station = live([{ ...NB, provenance: "live", expectedAt: iso(A + 3 * 60_000), leavesAt: iso(A + 3 * 60_000) }], true);
    expect(said(render(board))).toEqual(["13", "13"]);
  });

  it("a train 511's position says is stopped here is at the platform even past its time", () => {
    state.network = network("palo-alto");
    state.now = D + 5 * 60_000;
    const d = render();
    expect(drawn(d)).toContainEqual(["522", "at-platform"]);
    expect(banners(d)).toContain("At the platform · Express 522 · boards now");
    expect(banners(d)).not.toContain("leaves");
  });

  it("a stale view shows no train and no banner, and says why", () => {
    state.station = live([DEP, NB], true);
    state.now = A;
    const d = render();
    expect(drawn(d).filter(([, s]) => s !== "next")).toEqual([]);
    expect(banners(d)).toBe("");
    expect(d.body.textContent).toContain("Live times are out of date");
  });

  it("a stale network view doesn't hold a train at the platform", () => {
    state.network = network("palo-alto", true);
    state.now = D + 5 * 60_000;
    expect(drawn(render()).filter(([, s]) => s !== "next")).toEqual([]);
  });

  it("a departure 511 says is boarding (its position at the platform) is held there past its time", () => {
    state.station = live([{ ...DEP, status: "boarding" }, NB]);
    state.now = D + 5 * 60_000;
    expect(drawn(render())).toContainEqual(["522", "at-platform"]);
  });

  it("an estimated position standing here doesn't count, only a reported one", () => {
    const est = network("palo-alto");
    (est.view as unknown as { vehicles: { source: string }[] }).vehicles[0].source = "estimated";
    state.network = est;
    state.now = D + 5 * 60_000;
    expect(drawn(render()).filter(([, s]) => s !== "next")).toEqual([]);
  });

  it("each banner is keyed by its train, so a time change within a state keeps its node", () => {
    state.now = A + 10_000;
    const d = render();
    expect(d.querySelector('[role="status"] [data-banner]')?.getAttribute("data-banner")).toBe("522");
  });

  it("without the network topic the times alone decide", () => {
    state.network = null;
    state.now = A + 10_000;
    expect(drawn(render())).toContainEqual(["522", "at-platform"]);
    state.now = D + 5 * 60_000;
    expect(drawn(render()).filter(([, s]) => s !== "next")).toEqual([]);
  });
});

describe("the Station view without the live service", () => {
  it("says there are no live times rather than that no train is there", () => {
    state.station = { view: null, stale: true, asOf: null, source: null, cached: false, offsetMs: 0 };
    state.now = A;
    const d = render();
    expect(d.body.textContent).not.toContain("Live times are out of date");
    expect(d.body.textContent).not.toContain("No train at the platforms right now.");
  });
  // #240: "No live times from 511" only once the station's stream has answered (or there is no live service).
  it("with a board and no view, says 511 has no live times only once its stream has answered", () => {
    state.station = { view: null, stale: true, asOf: null, source: null, cached: false, offsetMs: 0 };
    state.now = A;
    const board: MapDeparture[] = [{ train: 425, service: "limited", departs: "18:51", status: "scheduled", provenance: "schedule", direction: "nb", destination: "San Francisco" }];
    for (const heard of ["waiting", "unheard"]) {
      state.heard = heard;
      const t = render(board).body.textContent;
      expect(t, heard).toContain("Live times from 511 haven’t reached the page yet, so no train is shown at the platforms.");
      expect(t, heard).not.toContain("No live times from 511 right now");
    }
    for (const heard of ["answered", "none"]) {
      state.heard = heard;
      expect(render(board).body.textContent, heard).toContain("No live times from 511 right now, so no train is shown at the platforms.");
    }
  });
});

// #240: the Station view's own timetable load said "Loading the timetable…" for ever when it failed.
describe("the Station view's timetable", () => {
  it("says it is loading while it is on its way, and that it couldn't load once it has failed", () => {
    state.station = { view: null, stale: true, asOf: null, source: null, cached: false, offsetMs: 0 };
    state.now = A;
    expect(render().body.textContent).toContain("Loading the timetable…");
    state.failed = true;
    const t = render().body.textContent;
    expect(t).toContain("The timetable couldn’t load here. Every train is on the Timetable page.");
    expect(t).not.toContain("Loading the timetable…");
  });
});

// #224: the sheet's notices said "From 511" however old the alerts copy behind them was.
describe("the Station view's notices", () => {
  const NOTICE = { id: "pa-1", severity: "minor", title: "The east elevator is out of service", body: "", startsAt: iso(A - 3_600_000), provenance: "live", affects: { stationIds: ["palo-alto"], trainNumbers: [], routeIds: [] } };
  const notice = (d: Document) => d.querySelector("[class*='notice'] a[href='/alerts']")?.textContent;
  const provenance = (d: Document) => d.body.textContent ?? "";
  it("a current alerts copy says From 511, in the link and the Provenance line", () => {
    state.station = live([DEP, NB], false, { alerts: [NOTICE], alertsAsOf: iso(A - 120_000), alertsStale: false });
    const d = render();
    expect(notice(d)).toBe("From 511");
    expect(provenance(d)).toContain("notices are from 511;");
  });
  it("an alerts copy the service says is stale says how old, though the trips are current", () => {
    state.now = A;
    state.station = live([DEP, NB], false, { alerts: [NOTICE], alertsAsOf: iso(A - 125 * 60_000), alertsStale: true });
    const d = render();
    expect(notice(d)).toBe("From 511 · Stale · 125 min");
    expect(provenance(d)).toContain("notices are from 511 · Stale · 125 min;");
  });
  it("this device's copy says so, with its age", () => {
    state.now = A;
    state.station = { ...live([DEP, NB], true, { alerts: [NOTICE], alertsAsOf: iso(A - 12 * 60_000), alertsStale: false }), cached: true, status: "fallback" };
    expect(notice(render())).toBe("This device's last copy from 511 · Stale · 12 min");
  });
  it("a service that doesn't send the alerts' age claims none", () => {
    state.station = live([DEP, NB], false, { alerts: [NOTICE] });
    expect(notice(render())).toBe("From 511");
  });
});
