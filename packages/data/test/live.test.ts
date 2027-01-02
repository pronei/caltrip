import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { caltrain } from "../src/caltrain.ts";
import { NOW as realtimeNow, realtime, vehicles as fixtureVehicles } from "../src/fixtures/scenario-2026-10-22.ts";
import {
  fetchNow,
  loadFixtureView,
  normalizeView,
  resolveTopic,
  subscribe,
  type AlertsView,
  type EventSourceCtor,
  type EventSourceLike,
  type StationView,
  type TripView,
} from "../src/live/browser.ts";
import { fixtureView } from "../src/live/fallback.ts";
import { createLiveClient, decodeFeed, fetchFeed, parseStopMonitoring, toSnapshot, withStopVisits } from "../src/live/client.ts";
import { stopState } from "../src/live/merge.ts";
import { normalizeDeparture } from "../src/live/views.ts";

// Recorded from 511 for agency=CT on Friday, October 23, 2026, 10:42 PM.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/511/${name}`, import.meta.url));
const feeds = {
  tripUpdates: decodeFeed(fixture("tripupdates.pb")),
  vehiclePositions: decodeFeed(fixture("vehiclepositions.pb")),
  serviceAlerts: decodeFeed(fixture("servicealerts.pb")),
};

describe("toSnapshot on recorded 511 feeds", () => {
  const snap = toSnapshot(caltrain, feeds);

  it("dates the snapshot from the feed header, in Pacific time", () => {
    expect(snap).toMatchObject({ asOf: "2026-10-23T22:42:26-07:00", provenance: "live", serviceDate: "2026-10-23" });
  });

  it("turns absolute stop times into delays at stations", () => {
    const t168 = snap.trips.find((t) => t.train === 168)!;
    expect(t168.stops[0]).toEqual({ stationId: "menlo-park", delayMinutes: 2 });
    expect(t168.stops.every((s) => caltrain.station(s.stationId))).toBe(true);
  });

  it("places vehicles between the train's stops, and boarding when stopped at one", () => {
    expect(snap.vehicles).toHaveLength(6);
    const v169 = snap.vehicles.find((v) => v.train === 169)!;
    expect(v169).toMatchObject({ between: ["hillsdale", "hillsdale"], fraction: 0, provenance: "live" });
    expect(stopState(caltrain.train(169, "2026-10-23")!, snap.trips.find((t) => t.train === 169), "hillsdale").boarding).toBe(true);
    const v168 = snap.vehicles.find((v) => v.train === 168)!;
    expect(v168.between[0]).not.toBe(v168.between[1]);
  });

  it("feeds departures() with live provenance", () => {
    const rows = caltrain.departures("palo-alto", null, snap.asOf, { realtime: snap, limit: 2 });
    expect(rows[0]).toMatchObject({ train: 168, departs: "22:44", delayMinutes: 2, status: "scheduled", provenance: "live" });
  });

  it("reads an empty alerts feed as no alerts", () => {
    expect(snap.alerts).toEqual([]);
  });

  it("targets an elevator alert at its station (recorded Thursday 2026-10-29, 5:50 PM)", () => {
    const evening = toSnapshot(caltrain, { ...feeds, serviceAlerts: decodeFeed(fixture("servicealerts-2026-10-29-evening.pb")) });
    expect(evening.alerts).toHaveLength(1);
    expect(evening.alerts[0]).toMatchObject({ title: expect.stringContaining("elevator"), affects: { stationIds: ["san-mateo"] }, provenance: "live" });
  });
});

describe("SIRI StopMonitoring", () => {
  it("flattens visits and takes platforms as tracks when 511 sends them", () => {
    const visits = parseStopMonitoring(fixture("stopmonitoring-70012.json").toString("utf8"));
    expect(visits[0]).toMatchObject({ tripId: "172", stopId: "70012", serviceDate: "2026-10-23", aimedDeparture: "2026-10-24T05:55:00Z" });
    // Caltrain's feed has no platform names today; a visit that has one becomes a track.
    const snap = withStopVisits(caltrain, toSnapshot(caltrain, feeds), [{ ...visits[0]!, platform: "2" }]);
    expect(snap.trips.find((t) => t.train === 172)!.stops.find((s) => s.stationId === "san-francisco")!.track).toBe("2");
  });

  it("strips the BOM 511 puts in front of JSON", () => {
    expect(parseStopMonitoring('﻿{"ServiceDelivery":{"StopMonitoringDelivery":{"MonitoredStopVisit":[]}}}')).toEqual([]);
  });
});

describe("createLiveClient", () => {
  it("replays the fixture scenario without a key", async () => {
    const client = createLiveClient({ schedule: caltrain });
    expect(client.mode).toBe("replay");
    expect(await client.snapshot()).toBe(realtime);
  });

  it("polls the three feeds with a key, and never leaks the key in errors", async () => {
    const files = { tripupdates: "tripupdates.pb", vehiclepositions: "vehiclepositions.pb", servicealerts: "servicealerts.pb" } as const;
    const fetch = vi.fn(async (url: URL | string | Request) => {
      const u = new URL(String(url));
      expect(u.searchParams.get("agency")).toBe("CT");
      const kind = u.pathname.split("/").pop() as keyof typeof files;
      return new Response(fixture(files[kind]));
    });
    const client = createLiveClient({ schedule: caltrain, apiKey: "secret-key", fetch: fetch as typeof globalThis.fetch });
    const snap = await client.snapshot();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(snap.trips.length).toBeGreaterThan(0);

    const failing = (async () => new Response("nope", { status: 401, statusText: "Unauthorized" })) as typeof globalThis.fetch;
    const err = await fetchFeed("tripupdates", { apiKey: "secret-key", fetch: failing }).catch((e: Error) => e);
    expect(String(err)).toMatch(/401/);
    expect(String(err)).not.toMatch(/secret-key/);
  });
});

// ── The browser client ("@caltrip/data/live/browser") ───────────────────────

/** Stands in for the browser's EventSource: records URLs, lets a test send events and errors. */
class FakeEventSource implements EventSourceLike {
  static all: FakeEventSource[] = [];
  static get last() {
    return FakeEventSource.all.at(-1)!;
  }
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  closed = false;
  private handlers = new Map<string, ((ev: { data: string; lastEventId: string }) => void)[]>();
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, fn: (ev: { data: string; lastEventId: string }) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  emit(type: string, id: string, data: unknown) {
    for (const fn of this.handlers.get(type) ?? []) fn({ data: JSON.stringify(data), lastEventId: id });
  }
  /** `fatal`: the browser gave up (404, wrong type) rather than retrying. */
  fail(fatal = false) {
    this.readyState = fatal ? 2 : 0;
    this.onerror?.({});
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
}

/* Payloads as services/live writes them: train numbers are strings. */
const H = { asOf: "2026-10-23T22:46:24-07:00", stale: false, source: "replay" };
const dep = (train: string, departs: string, extra: object = {}) => ({
  train, service: "local", direction: "nb", destination: "san-francisco", departs,
  scheduledAt: `2026-10-23T${departs}:00-07:00`, status: "scheduled", provenance: "schedule", ...extra,
});
const stationSnap = { ...H, station: "palo-alto", departures: [dep("169", "22:40"), dep("171", "23:10")], alerts: [] };

describe("browser client", () => {
  beforeEach(() => {
    FakeEventSource.all = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  /** The probe after a fatal error: the service is there but the stream failed (not a 404). */
  const up = vi.fn(async (_url: string) => new Response("", { status: 503 }));
  const opts = { baseUrl: "http://live.test/", EventSource: FakeEventSource as unknown as EventSourceCtor, fetch: up as unknown as typeof fetch };

  it("reads a station id, a train number or 'vehicles' as the topic", () => {
    expect(resolveTopic("san-jose-diridon")).toEqual({ kind: "station", id: "san-jose-diridon" });
    expect(resolveTopic(526)).toEqual({ kind: "trip", train: 526 });
    expect(resolveTopic("526")).toEqual({ kind: "trip", train: 526 });
    expect(resolveTopic("M143")).toEqual({ kind: "trip", train: 143 });
    expect(resolveTopic("vehicles")).toEqual({ kind: "vehicles" });
    expect(resolveTopic("alerts")).toEqual({ kind: "alerts" });
    subscribe("palo-alto", opts);
    subscribe(526, opts);
    subscribe("vehicles", opts);
    subscribe("alerts", opts);
    expect(FakeEventSource.all.map((e) => e.url)).toEqual([
      "http://live.test/sse/station/palo-alto",
      "http://live.test/sse/trip/526",
      "http://live.test/sse/vehicles",
      "http://live.test/sse/alerts",
    ]);
  });

  it("takes a snapshot, then patches and freshness, in the package's terms", () => {
    const live = subscribe("palo-alto", opts);
    const seen: string[] = [];
    live.listen(() => seen.push(live.getSnapshot().status));
    expect(live.getSnapshot()).toMatchObject({ status: "connecting", view: null, stale: true });

    FakeEventSource.last.emit("snapshot", "e-1", stationSnap);
    const s1 = live.getSnapshot();
    expect(s1).toMatchObject({ status: "live", asOf: H.asOf, stale: false, source: "replay", lastEventId: "e-1" });
    expect((s1.view as StationView).departures.map((d) => d.train)).toEqual([169, 171]);
    expect(live.getSnapshot()).toBe(s1); // stable until something changes

    FakeEventSource.last.emit("patch", "e-2", {
      ...H, asOf: "2026-10-23T22:47:24-07:00", station: "palo-alto",
      departures: { upsert: [dep("171", "23:10", { delayMinutes: 3, provenance: "illustrative" }), dep("173", "22:55")], remove: ["169"] },
      alerts: { upsert: [{ id: "a1", severity: "minor", title: "t", body: "b", affects: { stationIds: [], trainNumbers: ["171"], routeIds: [] }, startsAt: H.asOf, provenance: "illustrative" }] },
    });
    const v2 = live.getSnapshot().view as StationView;
    // Re-sorted by scheduledAt: 173 (22:55) before 171 (23:10).
    expect(v2.departures.map((d) => [d.train, d.delayMinutes])).toEqual([[173, undefined], [171, 3]]);
    expect(v2.alerts[0]!.affects.trainNumbers).toEqual([171]);
    expect(live.getSnapshot()).toMatchObject({ asOf: "2026-10-23T22:47:24-07:00", lastEventId: "e-2" });

    FakeEventSource.last.emit("freshness", "e-3", { ...H, asOf: "2026-10-23T22:47:24-07:00", stale: true });
    expect(live.getSnapshot()).toMatchObject({ stale: true, status: "live", lastEventId: "e-3" });
    expect((live.getSnapshot().view as StationView).departures).toHaveLength(2);
    expect(seen).toEqual(["live", "live", "live"]);
  });

  it("patches a trip's stops in place, its status and its position", () => {
    const live = subscribe(526, opts);
    const stop = (stationId: string, departs: string) => ({ stationId, departs, scheduledAt: `2026-10-22T${departs}:00-07:00`, status: "upcoming", provenance: "schedule" });
    const pos = { train: "526", service: "express", direction: "sb", lat: 37.7, lon: -122.4, between: ["san-francisco", "22nd-street"], fraction: 0.5, asOf: H.asOf, provenance: "live" };
    FakeEventSource.last.emit("snapshot", "1", {
      ...H, train: "526", service: "express", direction: "sb", serviceDate: "2026-10-22", runsToday: true, status: "scheduled",
      stops: [stop("san-francisco", "18:20"), stop("22nd-street", "18:24")], position: null, alerts: [],
    });
    FakeEventSource.last.emit("patch", "2", { ...H, train: "526", status: "running", stops: { upsert: [{ ...stop("san-francisco", "18:20"), status: "departed" }] }, position: pos });
    let v = live.getSnapshot().view as TripView;
    expect(v.train).toBe(526);
    expect(v.status).toBe("running");
    expect(v.stops.map((s) => `${s.stationId}:${s.status}`)).toEqual(["san-francisco:departed", "22nd-street:upcoming"]);
    expect(v.position).toMatchObject({ train: 526, fraction: 0.5 });
    FakeEventSource.last.emit("patch", "3", { ...H, train: "526", position: null });
    v = live.getSnapshot().view as TripView;
    expect(v.position).toBeNull();
    expect(v.status).toBe("running");
  });

  it("follows the vehicles stream for the map", () => {
    const live = subscribe("vehicles", opts);
    const veh = (train: string, fraction: number) => ({ train, lat: 37.5, lon: -122.3, between: ["hillsdale", "san-mateo"], fraction, asOf: H.asOf, provenance: "illustrative" });
    FakeEventSource.last.emit("snapshot", "1", { ...H, vehicles: [veh("169", 0.2), veh("168", 0)] });
    FakeEventSource.last.emit("patch", "2", { ...H, vehicles: { upsert: [veh("169", 0.6), veh("171", 0)], remove: ["168"] } });
    expect(live.getSnapshot().view!.vehicles.map((v) => [v.train, v.fraction])).toEqual([[169, 0.6], [171, 0]]);
  });

  it("keeps a position the service estimated from 511's stop times marked as such (#122)", () => {
    const live = subscribe("vehicles", opts);
    // The service's estimate for 162 on 2026-11-17 (services/live README): its fix contradicted the stop updates.
    const est = { train: "162", service: "local", direction: "sb", lat: 37.61518, lon: -122.39923, between: ["san-bruno", "millbrae"], fraction: 0.5, asOf: "2026-11-18T04:43:30Z", provenance: "live", estimated: "stop-times" };
    const fix = { ...est, train: "164", estimated: undefined, bearing: 160 };
    FakeEventSource.last.emit("snapshot", "1", { ...H, vehicles: [fix] });
    FakeEventSource.last.emit("patch", "2", { ...H, vehicles: { upsert: [est] } });
    const vs = live.getSnapshot().view!.vehicles;
    expect(vs.map((v) => [v.train, v.estimated])).toEqual([[162, "stop-times"], [164, undefined]]);
  });

  it("follows the line's alerts: every alert, patched by id, with the elevator an alert names", () => {
    const live = subscribe("alerts", opts);
    // As the service sends them (README › Payloads); text from the evening recording's one alert.
    const elevator = {
      id: "CT_smt", severity: "minor", title: "Accessibility: Northbound elevator out of service at San Mateo Station.", body: "b",
      affects: { stationIds: ["san-mateo"], trainNumbers: [], routeIds: [], elevators: [{ id: "SMT-01-NB", stationId: "san-mateo", name: "San Mateo Northbound" }] },
      startsAt: H.asOf, provenance: "illustrative",
    };
    FakeEventSource.last.emit("snapshot", "1", { ...H, alerts: [] });
    expect(live.getSnapshot()).toMatchObject({ status: "live", view: { alerts: [] }, stale: false });
    const a154 = { id: "A154", severity: "major", title: "t", body: "b", affects: { stationIds: [], trainNumbers: ["154"], routeIds: [] }, startsAt: H.asOf, provenance: "illustrative" };
    FakeEventSource.last.emit("patch", "2", { ...H, alerts: { upsert: [elevator, a154] } });
    let v = live.getSnapshot().view as AlertsView;
    expect(v.alerts.map((a) => a.id)).toEqual(["A154", "CT_smt"]);
    expect(v.alerts[0]!.affects.trainNumbers).toEqual([154]);
    expect(v.alerts[1]!.affects.elevators).toEqual([{ id: "SMT-01-NB", stationId: "san-mateo", name: "San Mateo Northbound" }]);
    FakeEventSource.last.emit("patch", "3", { ...H, alerts: { remove: ["A154"] } });
    FakeEventSource.last.emit("freshness", "4", { ...H, stale: true });
    v = live.getSnapshot().view as AlertsView;
    expect(v.alerts.map((a) => a.id)).toEqual(["CT_smt"]);
    expect(live.getSnapshot()).toMatchObject({ stale: true, lastEventId: "4" });
  });

  it("keeps the alerts' own freshness on station and trip views, through patches and freshness events (#158)", () => {
    const old = "2026-10-23T20:40:00-07:00";
    const live = subscribe("palo-alto", opts);
    FakeEventSource.last.emit("snapshot", "1", { ...stationSnap, alertsAsOf: old, alertsStale: false });
    expect(live.getSnapshot().view).toMatchObject({ stale: false, alertsAsOf: old, alertsStale: false });
    // The board's header moves on; the alerts' copy doesn't, and goes stale.
    FakeEventSource.last.emit("patch", "2", { ...H, station: "palo-alto", departures: { remove: ["169"] }, alertsAsOf: old, alertsStale: true });
    expect(live.getSnapshot().view).toMatchObject({ stale: false, alertsAsOf: old, alertsStale: true });
    FakeEventSource.last.emit("freshness", "3", { ...H, alertsAsOf: H.asOf, alertsStale: false });
    expect(live.getSnapshot().view).toMatchObject({ alertsAsOf: H.asOf, alertsStale: false });

    const trip = subscribe(526, opts);
    FakeEventSource.last.emit("snapshot", "1", { ...H, train: "526", service: "express", direction: "sb", runsToday: true, status: "scheduled", stops: [], position: null, alerts: [], alertsAsOf: null, alertsStale: true });
    expect(trip.getSnapshot().view).toMatchObject({ alertsAsOf: null, alertsStale: true });
    FakeEventSource.last.emit("freshness", "2", { ...H, alertsAsOf: old, alertsStale: false });
    expect(trip.getSnapshot().view).toMatchObject({ alertsAsOf: old, alertsStale: false });
  });

  it("leaves the alerts' age unknown when the service doesn't send it (an older service)", () => {
    const live = subscribe("palo-alto", opts);
    FakeEventSource.last.emit("snapshot", "1", stationSnap);
    FakeEventSource.last.emit("freshness", "2", { ...H, stale: true });
    const v = live.getSnapshot().view as StationView;
    expect("alertsAsOf" in v || "alertsStale" in v).toBe(false);
  });

  it("resumes from the last event id when the stream drops, keeping the view, stale meanwhile", async () => {
    const live = subscribe("palo-alto", { ...opts, reconnectMs: 1000 });
    const first = FakeEventSource.last;
    first.open();
    first.emit("snapshot", "p-7", stationSnap);

    // A transient error: the browser retries by itself (with Last-Event-ID).
    first.fail();
    expect(live.getSnapshot()).toMatchObject({ status: "reconnecting", stale: true, source: "replay" });
    expect((live.getSnapshot().view as StationView).station).toBe("palo-alto");
    first.open(); // resumed; nothing was missed, so no event
    expect(live.getSnapshot()).toMatchObject({ status: "live", stale: false });

    // The browser gives up: the client checks it wasn't a 404, then reopens, passing the id as a query parameter.
    first.fail(true);
    expect(FakeEventSource.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(up).toHaveBeenLastCalledWith("http://live.test/now/station/palo-alto", expect.anything());
    expect(FakeEventSource.all).toHaveLength(2);
    expect(FakeEventSource.last.url).toBe("http://live.test/sse/station/palo-alto?lastEventId=p-7");
    // The service replays what was missed, as patches on the view the client kept.
    FakeEventSource.last.emit("patch", "p-8", { ...H, station: "palo-alto", departures: { remove: ["169"] } });
    expect(live.getSnapshot()).toMatchObject({ status: "live", lastEventId: "p-8" });
    expect((live.getSnapshot().view as StationView).departures.map((d) => d.train)).toEqual([171]);

    // Backoff doubles while the service stays away, even if a proxy accepts each connection first.
    FakeEventSource.last.open();
    FakeEventSource.last.fail(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeEventSource.all).toHaveLength(3);
    FakeEventSource.last.open();
    FakeEventSource.last.fail(true);
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeEventSource.all).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeEventSource.all).toHaveLength(4);
  });

  it("marks the view stale when nothing arrives for 45 s, and starts a new stream from where it was", () => {
    const live = subscribe("palo-alto", opts);
    const first = FakeEventSource.last;
    first.open();
    first.emit("snapshot", "p-7", stationSnap);
    // Heartbeats keep it live: a quiet stream is not a stale one.
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(15_000);
      first.emit("heartbeat", "", { now: "2026-10-23T05:47:00Z" });
    }
    expect(live.getSnapshot()).toMatchObject({ status: "live", stale: false, lastEventId: "p-7" });
    // The process hangs with the connection open: no events, no error.
    vi.advanceTimersByTime(44_999);
    expect(live.getSnapshot().stale).toBe(false);
    vi.advanceTimersByTime(1);
    expect(live.getSnapshot()).toMatchObject({ status: "reconnecting", stale: true });
    expect((live.getSnapshot().view as StationView).station).toBe("palo-alto");
    expect(first.closed).toBe(true);
    expect(FakeEventSource.last.url).toBe("http://live.test/sse/station/palo-alto?lastEventId=p-7");
    // The new stream's heartbeat says the service is back.
    FakeEventSource.last.emit("heartbeat", "", { now: "2026-10-23T05:48:00Z" });
    expect(live.getSnapshot()).toMatchObject({ status: "live", stale: false });
  });

  it("takes the service's clock from its heartbeat", () => {
    vi.setSystemTime(new Date("2026-11-13T18:00:00Z"));
    const live = subscribe("palo-alto", opts);
    expect(live.getSnapshot().clockOffsetMs).toBeNull();
    FakeEventSource.last.emit("heartbeat", "", { now: "2026-10-30T00:49:55Z" }); // a replay's evening
    expect(live.getSnapshot().clockOffsetMs).toBe(Date.parse("2026-10-30T00:49:55Z") - Date.parse("2026-11-13T18:00:00Z"));
    expect(live.getSnapshot().status).toBe("connecting"); // a heartbeat alone isn't a view
  });

  it("gives up on a topic the service says doesn't exist", async () => {
    const live = subscribe("atlantis", { ...opts, reconnectMs: 1000 });
    FakeEventSource.last.emit("not-found", "", { status: 404, error: "unknown station atlantis" });
    expect(live.getSnapshot()).toMatchObject({ status: "not-found", view: null, stale: true });
    expect(FakeEventSource.last.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeEventSource.all).toHaveLength(1);
    expect(live.getSnapshot().status).toBe("not-found");

    // A service (or proxy) that answers 404 instead: the probe after the fatal error finds out.
    const missing = vi.fn(async () => new Response("{}", { status: 404 }));
    const train = subscribe(9999, { ...opts, fetch: missing as unknown as typeof fetch, reconnectMs: 1000 });
    FakeEventSource.last.fail(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(missing).toHaveBeenCalledWith("http://live.test/now/trip/9999", expect.anything());
    expect(FakeEventSource.all).toHaveLength(2);
    expect(train.getSnapshot().status).toBe("not-found");
  });

  it("starts over from a snapshot when a patch arrives with nothing to apply it to", () => {
    const live = subscribe("palo-alto", { ...opts, reconnectMs: 1000 });
    FakeEventSource.last.emit("patch", "x-2", { ...H, station: "palo-alto", departures: { remove: ["169"] } });
    expect(FakeEventSource.all[0]!.closed).toBe(true);
    vi.advanceTimersByTime(999); // through the backoff, so a confused server can't make it spin
    expect(FakeEventSource.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.last.url).toBe("http://live.test/sse/station/palo-alto");
    FakeEventSource.last.emit("snapshot", "x-3", stationSnap);
    expect(live.getSnapshot().status).toBe("live");
  });

  it("starts from a first-paint view and its id without a gap", () => {
    const initial = { view: normalizeView(resolveTopic("palo-alto"), stationSnap), lastEventId: "n-4" };
    const live = subscribe("palo-alto", { ...opts, initial });
    expect(FakeEventSource.last.url).toBe("http://live.test/sse/station/palo-alto?lastEventId=n-4");
    expect(live.getSnapshot()).toMatchObject({ status: "live", lastEventId: "n-4" });
    FakeEventSource.last.emit("patch", "n-5", { ...H, station: "palo-alto", departures: { remove: ["171"] } });
    expect((live.getSnapshot().view as StationView).departures.map((d) => d.train)).toEqual([169]);

    // With nothing to follow it (SSR), a first paint doesn't pass for live.
    const frozen = subscribe("palo-alto", { ...opts, EventSource: null, initial });
    expect(frozen.getSnapshot()).toMatchObject({ status: "reconnecting", stale: true, source: "replay" });
  });

  it("drops alert train ids that aren't train numbers", () => {
    const v = normalizeView(resolveTopic("palo-alto"), {
      ...stationSnap,
      alerts: [{ id: "a", severity: "info", title: "", body: "", affects: { stationIds: [], trainNumbers: ["171", "M143", "special-1"], routeIds: [] }, startsAt: H.asOf, provenance: "live" }],
    }) as StationView;
    expect(v.alerts[0]!.affects.trainNumbers).toEqual([171, 143]);
  });

  it("falls back to the fixture scenario when asked to and the service is unreachable, labelled as such", () => {
    const live = subscribe("san-jose-diridon", { ...opts, fallback: fixtureView });
    FakeEventSource.last.fail();
    const s = live.getSnapshot();
    expect(s).toMatchObject({ status: "fallback", source: "fixture", stale: true, asOf: realtimeNow });
    const v = s.view as StationView;
    expect(v.departures.map((d) => [d.train, d.departs, d.direction])).toEqual([[153, "17:58", "nb"], [527, "18:22", "nb"], [155, "18:28", "nb"]]);
    expect(v.departures[0]).toMatchObject({ status: "boarding", track: "4", provenance: "illustrative", scheduledAt: "2026-10-22T17:58:00-07:00" });
    expect(v.departures[2]!.provenance).toBe("schedule");
    // Targeted as the service does: the station, its trains, their routes, the whole agency.
    expect(v.alerts.map((a) => a.id).sort()).toEqual(["construction-diridon", "delay-154", "fare-change-2027", "holiday-train-2026"]);
    expect(subscribe(526, { ...opts, fallback: fixtureView, EventSource: null }).getSnapshot()).toMatchObject({ status: "fallback", view: null, stale: true });

    // The service comes up: its snapshot replaces the fixture.
    FakeEventSource.last.open();
    FakeEventSource.last.emit("snapshot", "s-1", { ...H, station: "san-jose-diridon", departures: [], alerts: [] });
    expect(live.getSnapshot()).toMatchObject({ status: "live", source: "replay" });
    // And once it has answered, losing it keeps its view rather than the fixture.
    FakeEventSource.last.fail();
    expect(live.getSnapshot()).toMatchObject({ status: "reconnecting", source: "replay" });
  });

  it("falls back to the scenario's alerts, every one, for the line's alerts topic", () => {
    const v = fixtureView(resolveTopic("alerts")) as AlertsView;
    expect(v).toMatchObject({ source: "fixture", stale: true, asOf: realtimeNow });
    expect(v.alerts.map((a) => a.id)).toEqual([...realtime.alerts.map((a) => a.id)].sort());
  });

  it("falls back after a timeout when the service never answers, and without EventSource at all", () => {
    const live = subscribe("vehicles", { ...opts, fallback: fixtureView, fallbackAfterMs: 500 });
    vi.advanceTimersByTime(499);
    expect(live.getSnapshot().status).toBe("connecting");
    vi.advanceTimersByTime(1);
    expect(live.getSnapshot().view!.vehicles.map((v) => v.train)).toEqual(fixtureVehicles.map((v) => v.train).sort((a, b) => a - b));

    const ssr = subscribe("san-francisco", { baseUrl: "http://live.test", EventSource: null, fallback: fixtureView });
    expect(ssr.getSnapshot()).toMatchObject({ status: "fallback", source: "fixture" });
    expect((ssr.getSnapshot().view as StationView).departures.find((d) => d.train === 526)).toMatchObject({ departs: "18:20", track: "6", direction: "sb" });
    // A topic the scenario doesn't cover falls back to nothing, still labelled.
    const other = subscribe("belmont", { ...opts, fallback: fixtureView, fallbackAfterMs: 0 });
    vi.advanceTimersByTime(0);
    expect(other.getSnapshot()).toMatchObject({ status: "fallback", view: null, stale: true });
    // By default there is no fallback: nothing illustrative unless a page asks for it.
    const none = subscribe("san-jose-diridon", { ...opts, fallbackAfterMs: 0 });
    vi.advanceTimersByTime(0);
    expect(none.getSnapshot()).toMatchObject({ status: "fallback", view: null, stale: true });
  });

  it("closes cleanly", () => {
    const live = subscribe("palo-alto", opts);
    live.close();
    expect(FakeEventSource.last.closed).toBe(true);
    expect(live.getSnapshot().status).toBe("closed");
    vi.advanceTimersByTime(10_000);
    expect(live.getSnapshot().status).toBe("closed");
  });

  it("fetches a first-paint view with its event id, or null when the service is away", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(stationSnap), { headers: { "X-Last-Event-ID": "n-9" } }));
    const now = await fetchNow("palo-alto", { baseUrl: "http://live.test", fetch: fetch as unknown as typeof globalThis.fetch });
    expect(fetch).toHaveBeenCalledWith("http://live.test/now/station/palo-alto", expect.anything());
    expect(now).toMatchObject({ lastEventId: "n-9", view: { station: "palo-alto", departures: [{ train: 169 }, { train: 171 }] } });
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await fetchNow(526, { fetch: down as unknown as typeof globalThis.fetch })).toBeNull();
  });
});

// The design scenario at San Jose Diridon, on both sides: services/live asserts
// the same rows (internal/merge TestScenarioDiridonNorthbound).
describe("Diridon northbound at the fixture time", () => {
  it("is 153, 527, 155 from the published schedule", () => {
    const rows = caltrain.departures("san-jose-diridon", null, realtimeNow, { direction: "nb", limit: 3 });
    expect(rows.map((r) => [r.train, r.departs, r.provenance])).toEqual([[153, "17:58", "schedule"], [527, "18:22", "schedule"], [155, "18:28", "schedule"]]);
  });

  it("is 153, 527, 155 in the browser client's fallback", () => {
    const v = fixtureView(resolveTopic("san-jose-diridon")) as StationView;
    expect(v.departures.filter((d) => d.direction === "nb" && d.status !== "departed").map((d) => d.train)).toEqual([153, 527, 155]);
  });
});

describe("the browser entry", () => {
  it("imports nothing from Node, the schedule JSON or protobuf", () => {
    const seen = new Set<string>();
    const walk = (url: URL) => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      const src = readFileSync(url, "utf8");
      for (const [, spec] of src.matchAll(/^(?:import|export)[^;]*?from\s+"([^"]+)"/gms)) {
        expect(spec, `${url.pathname} imports ${spec}`).toMatch(/^\.\.?\//);
        expect(spec).not.toMatch(/caltrain|generated|client/);
        walk(new URL(spec!, url));
      }
    };
    walk(new URL("../src/live/browser.ts", import.meta.url));
    // The fixture scenario isn't among them: it is a lazy import (loadFixtureView), so no bundle carries it unasked.
    expect([...seen].map((u) => u.split("/src/")[1]).sort()).toEqual(["core/registry.ts", "core/types.ts", "live/browser.ts", "live/views.ts", "network/types.ts", "types.ts"]);
  });

  it("loads the fixture fallback on demand", async () => {
    expect(await loadFixtureView()).toBe(fixtureView);
  });
});

describe("normalizeDeparture", () => {
  const wire = { train: "522", service: "express", direction: "sb", departs: "18:38", scheduledAt: "2026-10-22T18:38:00-07:00", status: "scheduled", provenance: "live" };
  it("keeps 511's arrival and departure when present", () => {
    const d = normalizeDeparture({ ...wire, expectedAt: "2026-10-22T18:38:10-07:00", arrivesAt: "2026-10-22T18:38:10-07:00", leavesAt: "2026-10-22T18:39:00-07:00" });
    expect(d.arrivesAt).toBe("2026-10-22T18:38:10-07:00");
    expect(d.leavesAt).toBe("2026-10-22T18:39:00-07:00");
    expect(d.train).toBe(522);
  });
  it("leaves them undefined when absent", () => {
    const d = normalizeDeparture(wire);
    expect(d.arrivesAt).toBeUndefined();
    expect(d.leavesAt).toBeUndefined();
  });
});
