// @vitest-environment jsdom
// The Ride card against the live service's trip view: a train at its first station hasn't left, one rule for how late
// it is, only the alerts about this ride. The trips are in the shapes the service sent on Saturday 26 Dec 2026.
import type { LiveAlert, TripView } from "@caltrip/data/live/browser";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RideRun } from "./RideIsland";

const at = (hhmmss: string) => Date.parse(`2026-12-26T${hhmmss}-08:00`);
const IDS = ["san-francisco", "22nd-street", "san-mateo", "palo-alto"];
const NAMES = ["San Francisco", "22nd Street", "San Mateo", "Palo Alto"];
const TIMES = ["20:55", "21:00", "21:30", "21:46"];
let host: HTMLElement;
let unmount = () => {};
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => unmount());
  host.remove();
  vi.doUnmock("../lib/live");
  vi.doUnmock("../lib/runs");
  vi.unstubAllGlobals();
});

const elevator = (side: "Northbound" | "Southbound", stationId: string, name: string): LiveAlert => ({
  id: `${stationId}-${side}`, severity: "minor", title: `${side} elevator out of service`, body: "b", startsAt: "2026-12-20T08:00:00Z", provenance: "live",
  affects: { stationIds: [stationId], trainNumbers: [], routeIds: [], elevators: [{ id: "X", stationId, name: `${name} ${side}` }] },
});

/** Train 654 at `now`: how early or late 511 expects it at each stop (seconds), where it is, and its alerts. */
async function ride(now: number, o: { seconds?: number; view?: Partial<TripView>; left?: number; date?: string } = {}) {
  const { seconds = 0, view = {}, left = 0, date = "2026-12-26" } = o;
  const trip = {
    source: "511", stale: false, asOf: new Date(now - 20_000).toISOString(), train: 654, service: "weekend", direction: "sb", serviceDate: "2026-12-26", runsToday: true,
    status: left ? "running" : "scheduled", position: null, alerts: [],
    stops: IDS.map((stationId, i) => ({
      stationId, departs: TIMES[i]!, scheduledAt: new Date(at(`${TIMES[i]}:00`)).toISOString(), expectedAt: new Date(at(`${TIMES[i]}:00`) + seconds * 1000).toISOString(),
      delayMinutes: Math.round(seconds / 60), status: i < left ? "departed" : "upcoming", provenance: "live",
    })),
    ...view,
  } as unknown as TripView;
  const live = { view: trip, asOf: Date.parse(trip.asOf!), stale: false, source: "511", status: "live", cached: false };
  vi.doMock("../lib/live", () => ({ useLive: () => live, useNow: () => new Date(now), nowOffsetMs: () => 0 }));
  const dayStart = Date.parse(`${date}T00:00:00-08:00`);
  vi.doMock("../lib/runs", () => ({ pickRun: () => ({ date, times: TIMES, first: dayStart + (20 * 60 + 55) * 60_000, dayStart }) }));
  const { default: RideIsland } = await import("./RideIsland");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  unmount = () => root.unmount();
  act(() => root.render(<RideIsland train="654" service="local" from="San Francisco" to="Palo Alto" runs={[] as RideRun[]}
    stations={IDS.map((id, i) => ({ id, name: NAMES[i]!, time: TIMES[i]! }))} />));
  await vi.waitFor(() => expect(host.querySelector("[aria-live=polite]")!.textContent).not.toContain("Finding"));
}
const next = () => host.querySelector("[aria-live=polite]")!.textContent!.replace(/\s+/g, " ");
const card = () => host.querySelector("section")!.textContent!.replace(/\s+/g, " ");
const stop = (i: number) => host.querySelectorAll("ol li")[i]!;
const position = (between: [string, string], fraction: number) => ({ train: 654, lat: 37.7757, lon: -122.395, between, fraction, asOf: new Date(at("20:54:00")).toISOString(), provenance: "live" }) as TripView["position"];
const HERE = position(["san-francisco", "22nd-street"], 0.028);

it("a train at its first station's platform hasn't left it", async () => {
  await ride(at("20:27:00"), { view: { position: HERE } });
  expect(next()).toBe("Boards atSan Francisco8:55 PM leaves in 28 min ");
  expect(stop(0).className).not.toMatch(/passed/);
});
it("has left once 511 says so, or its time has passed", async () => {
  await ride(at("20:54:30"), { left: 1, view: { position: position(["san-francisco", "22nd-street"], 0.2) } });
  expect(next()).toContain("Next stop22nd Street");
  expect(stop(0).className).toMatch(/passed/);
});
it("has left once its departure time has passed", async () => {
  await ride(at("20:56:00"), { view: { position: HERE } });
  expect(next()).toContain("Next stop22nd Street");
});
it("standing at the rider's stop, it has arrived", async () => {
  await ride(at("21:45:00"), { left: 3, view: { position: position(["palo-alto", "palo-alto"], 0) } });
  expect(next()).toBe("ArrivedPalo Alto");
});

it("36 seconds early is on time, at the timetable's time everywhere", async () => {
  await ride(at("21:10:00"), { left: 2, seconds: -36 });
  expect(card()).toContain("On time");
  expect(card()).not.toContain("early");
  expect(card()).toContain("Arrive Palo Alto9:46 PM");
  expect(stop(3).textContent).toContain("9:46");
});
it("minutes early are said the same in the header, the arrival and the stops", async () => {
  await ride(at("21:10:00"), { left: 2, seconds: -150 });
  expect(card()).not.toContain("On time");
  expect(card().match(/2 min early/g)).toHaveLength(2);
  expect(card()).toContain("Arrive Palo Alto9:44 PM");
  expect(stop(3).textContent).toContain("9:44");
});
it("minutes late are too", async () => {
  await ride(at("21:10:00"), { left: 2, seconds: 240 });
  expect(card()).toContain("+4");
  expect(card()).toContain("Arrive Palo Alto9:50 PMwith the 4 min delay");
  expect(stop(3).textContent).toContain("9:50");
  expect(host.textContent).toContain("your stop's time includes 511's delay");
});

it("never says 'in 0 min'", async () => {
  await ride(at("21:29:40"), { left: 2 });
  expect(next()).toBe("Next stopSan Mateo9:30 PM now");
});

it("leaves out an alert about another station's northbound elevator", async () => {
  await ride(at("20:27:00"), { view: { alerts: [elevator("Northbound", "san-mateo", "San Mateo"), elevator("Northbound", "palo-alto", "Palo Alto")] } });
  expect(card()).not.toContain("alert");
  expect(host.querySelector("#ride-alerts")).toBeNull();
});
it("keeps one about the rider's own station, this way", async () => {
  await ride(at("20:27:00"), { view: { alerts: [elevator("Southbound", "palo-alto", "Palo Alto")] } });
  expect(card()).toContain("1 alert");
  expect(host.querySelector("#ride-alerts")!.textContent).toContain("Elevator at Palo Alto, southbound");
});
it("leaves out an alert about today's train on a page showing Monday's", async () => {
  const today: LiveAlert = { id: "t", severity: "minor", title: "Train 654 delayed", body: "b", startsAt: "2026-12-26T08:00:00Z", provenance: "live", affects: { stationIds: [], trainNumbers: [654], routeIds: [] } };
  await ride(at("20:27:00"), { date: "2026-12-28", view: { alerts: [today] } });
  expect(host.querySelector("#ride-alerts")).toBeNull();
});
