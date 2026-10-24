import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { caltrain } from "../src/caltrain.ts";
import { realtime } from "../src/fixtures/scenario-2026-10-22.ts";
import { createLiveClient, decodeFeed, fetchFeed, parseStopMonitoring, toSnapshot, withStopVisits } from "../src/live/client.ts";
import { stopState } from "../src/live/merge.ts";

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
