import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vehicles as fixtureVehicles } from "../src/fixtures/scenario-2026-10-22.ts";
import { resolveTopic, subscribe, topicPath, type ConnectionsView, type EventSourceCtor, type EventSourceLike, type NetworkView } from "../src/live/browser.ts";
import { CALTRAIN_ALONG_M, CONNECTING, fixtureView } from "../src/live/fallback.ts";
import type { Network } from "../src/network/types.ts";

const network = JSON.parse(readFileSync(new URL("../generated/network.json", import.meta.url), "utf8")) as Network;

class FakeEventSource implements EventSourceLike {
  static all: FakeEventSource[] = [];
  static get last() {
    return FakeEventSource.all.at(-1)!;
  }
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  private handlers = new Map<string, ((ev: { data: string; lastEventId: string }) => void)[]>();
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, fn: (ev: { data: string; lastEventId: string }) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  emit(type: string, id: string, data: unknown) {
    for (const fn of this.handlers.get(type) ?? []) fn({ data: JSON.stringify(data), lastEventId: id });
  }
  close() {
    this.readyState = 2;
  }
}

/* As services/live writes them (internal/netview); every value is made up. */
const H = { asOf: "2026-11-27T17:00:00Z", stale: false, source: "replay" };
const veh = (id: string, system: string, alongM: number, extra: object = {}) => ({
  id, system, line: system === "caltrain" ? "caltrain" : `${system}:red`, alongM, asOf: H.asOf, source: "estimated", provenance: "illustrative", ...extra,
});
const row = (system: string, vehicles: number) => ({ system, feed: "replay", positions: "estimated", asOf: H.asOf, stale: false, vehicles });

describe("network and connections topics", () => {
  beforeEach(() => {
    FakeEventSource.all = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  const opts = { baseUrl: "http://live.test/", EventSource: FakeEventSource as unknown as EventSourceCtor };

  it("resolves and paths the two topics", () => {
    expect(resolveTopic("network")).toEqual({ kind: "network" });
    expect(resolveTopic("connections:millbrae")).toEqual({ kind: "connections", id: "millbrae" });
    expect(topicPath({ kind: "network" })).toBe("network");
    expect(topicPath({ kind: "connections", id: "san-jose-diridon" })).toBe("connections/san-jose-diridon");
    subscribe("network", opts);
    subscribe("connections:millbrae", opts);
    expect(FakeEventSource.all.map((e) => e.url)).toEqual(["http://live.test/sse/network", "http://live.test/sse/connections/millbrae"]);
  });

  it("takes a network snapshot, then patches vehicles by id and systems whole", () => {
    const live = subscribe("network", opts);
    FakeEventSource.last.emit("snapshot", "1", {
      ...H, everySeconds: 60, systems: [row("caltrain", 1), row("bart", 2)],
      vehicles: [veh("150", "caltrain", 21683, { source: "reported", label: "Local 150" }), veh("bart:1", "bart", 900), veh("bart:2", "bart", 4000)],
    });
    let v = live.getSnapshot().view as NetworkView;
    expect(v.everySeconds).toBe(60);
    expect(v.vehicles.map((x) => x.id)).toEqual(["150", "bart:1", "bart:2"]);

    FakeEventSource.last.emit("patch", "2", {
      ...H, everySeconds: 79, systems: [row("caltrain", 1), row("bart", 1)],
      vehicles: { upsert: [veh("bart:1", "bart", 1500, { prev: { station: "bart:sbrn", alongM: 1000, at: H.asOf } })], remove: ["bart:2"] },
    });
    v = live.getSnapshot().view as NetworkView;
    expect(v.vehicles.map((x) => [x.id, x.alongM])).toEqual([["150", 21683], ["bart:1", 1500]]);
    expect(v.vehicles[1]!.prev).toEqual({ station: "bart:sbrn", alongM: 1000, at: H.asOf });
    expect(v.everySeconds).toBe(79);
    expect(v.systems.find((s) => s.system === "bart")!.vehicles).toBe(1);

    // A patch with no systems keeps them.
    FakeEventSource.last.emit("patch", "3", { ...H, everySeconds: 79, vehicles: { upsert: [veh("bart:3", "bart", 10)] } });
    v = live.getSnapshot().view as NetworkView;
    expect(v.systems).toHaveLength(2);
    expect(v.vehicles.map((x) => x.id)).toEqual(["150", "bart:1", "bart:3"]);
  });

  it("a quiet timetabled system's next departure comes through on its row, and goes when a patch drops it", () => {
    const live = subscribe("network", opts);
    const quiet = { ...row("ferry", 0), positions: "reported", nextAt: "2026-11-28T08:30:00Z" };
    FakeEventSource.last.emit("snapshot", "1", { ...H, everySeconds: 60, systems: [row("bart", 2), quiet], vehicles: [] });
    let v = live.getSnapshot().view as NetworkView;
    const ferry: NetworkView["systems"][number] = v.systems.find((s) => s.system === "ferry")!;
    expect(ferry.nextAt).toBe("2026-11-28T08:30:00Z");
    expect(v.systems.find((s) => s.system === "bart")!.nextAt).toBeUndefined();
    FakeEventSource.last.emit("patch", "2", { ...H, everySeconds: 60, systems: [row("bart", 2), row("ferry", 1)] });
    v = live.getSnapshot().view as NetworkView;
    expect(v.systems.find((s) => s.system === "ferry")!.nextAt).toBeUndefined();
  });

  it("replaces a station's connecting systems whole on a patch", () => {
    const live = subscribe("connections:millbrae", opts);
    const dep = (at: string) => ({ line: "bart:red", lineName: "Red", color: "#ff0000", destination: "Richmond", at, source: "estimated", provenance: "illustrative" });
    const sys = (departures: object[]) => ({ system: "bart", station: "bart:millbrae-bart", name: "Millbrae BART", feed: "replay", stale: false, asOf: H.asOf, departures });
    FakeEventSource.last.emit("snapshot", "1", { ...H, station: "millbrae", systems: [sys([dep("2026-11-27T17:05:00Z"), dep("2026-11-27T17:20:00Z")])] });
    FakeEventSource.last.emit("patch", "2", { ...H, station: "millbrae", systems: [sys([dep("2026-11-27T17:20:00Z")])] });
    const v = live.getSnapshot().view as ConnectionsView;
    expect(v.station).toBe("millbrae");
    expect(v.systems[0]!.departures.map((d) => d.at)).toEqual(["2026-11-27T17:20:00Z"]);
  });
});

describe("the fallback for the two topics", () => {
  it("draws the scenario's Caltrain trains as network vehicles, and every other system as silent", () => {
    const v = fixtureView({ kind: "network" }) as NetworkView;
    expect(v).toMatchObject({ source: "fixture", stale: true });
    expect(v.vehicles.map((x) => x.id)).toEqual(fixtureVehicles.map((x) => String(x.train)).sort());
    for (const x of v.vehicles) expect(x).toMatchObject({ system: "caltrain", line: "caltrain", provenance: "illustrative" });
    // 150 stands at Hillsdale; 152 is 0.4 of the way from San Francisco to 22nd Street.
    expect(v.vehicles.find((x) => x.id === "150")).toMatchObject({ standing: "hillsdale", alongM: CALTRAIN_ALONG_M.hillsdale });
    expect(v.vehicles.find((x) => x.id === "152")!.alongM).toBeCloseTo(0.4 * CALTRAIN_ALONG_M["22nd-street"]!, 0);
    expect(v.vehicles.find((x) => x.id === "151")!.reverse).toBe(true);
    expect(v.systems.map((s) => s.system)).toEqual(network.systems.map((s) => s.id));
    for (const s of v.systems.slice(1)) expect(s).toMatchObject({ positions: "none", note: "No live data right now", vehicles: 0 });
  });

  it("lists a station's connecting systems with no departures", () => {
    const v = fixtureView({ kind: "connections", id: "millbrae" }) as ConnectionsView;
    expect(v).toMatchObject({ source: "fixture", stale: true, station: "millbrae" });
    expect(v.systems).toEqual([{ system: "bart", station: "bart:millbrae-bart", name: "Millbrae BART", feed: "fixture", stale: true, asOf: null, departures: [], note: "No live data right now" }]);
    expect((fixtureView({ kind: "connections", id: "palo-alto" }) as ConnectionsView).systems).toEqual([]);
  });

  it("keeps its literals in step with the network file", () => {
    const line = network.systems[0]!.lines[0]!;
    for (const [station, along] of Object.entries(CALTRAIN_ALONG_M)) {
      expect(line.stops.find((s) => s.station === station)?.alongM, station).toBe(along);
    }
    const near = (ct: string, sys: string) => {
      const c = network.systems[0]!.stations.find((s) => s.id === ct)!;
      const d = (s: { lon: number; lat: number }) => Math.hypot((s.lon - c.lon) * Math.cos((c.lat * Math.PI) / 180), s.lat - c.lat);
      return [...network.systems.find((s) => s.id === sys)!.stations].sort((a, b) => d(a) - d(b))[0]!;
    };
    const expected = Object.fromEntries(
      Object.entries(network.interchanges).map(([ct, systems]) => [ct, systems.map((sys) => { const s = near(ct, sys); return { system: sys, station: s.id, name: s.name }; })]),
    );
    expect(CONNECTING).toEqual(expected);
  });
});
