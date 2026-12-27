import { describe, expect, it } from "vitest";
import type { NetworkSystemStatus, NetworkView, StationView, TripView } from "@caltrip/data/live/browser";
import { defaults } from "../baymap/systems";
import type { Live } from "./live";
import { sourcesFor, type SourcesOf } from "./sources";

const NOW = Date.parse("2026-12-01T17:57:20-08:00");
const ago = (s: number) => NOW - s * 1000, iso = (s: number) => new Date(ago(s)).toISOString();
const ON = { service: true, scenario: false, online: true };
const live = <V extends StationView | TripView | NetworkView>(view: Partial<V> | null, o: Partial<Live> = {}): Live<V> => ({
  view: view as V | null, stale: false, asOf: view ? ago(8) : null, source: view ? "511" : null, status: "live", offsetMs: 0, clockOffsetMs: 0, cached: false, ...o,
}) as Live<V>;
const fresh = { alertsAsOf: iso(170), alertsStale: false };
const board = (l: Live<StationView> | null, used = true): SourcesOf => ({ of: "board", live: l, used });
const brief = (s: ReturnType<typeof sourcesFor>) => s.rows.map((r) => [r.state, r.what, r.when, r.at]);

describe("a station board", () => {
  it("fresh: a row a feed, each with its own age, then the timetable's build", () => {
    const s = sourcesFor(board(live<StationView>(fresh)), NOW, ON);
    expect(s).toMatchObject({ state: "live", ageSeconds: 8, late: undefined, top: undefined });
    expect(brief(s).slice(0, 2)).toEqual([["live", "Delays and expected times", "8 s ago", "5:57:12 PM"], ["live", "Alerts", "3 min ago", "5:54:30 PM"]]);
    expect(s.rows[1]!.who).toBe("From 511, checked every 5 min");
    expect(s.rows[2]).toMatchObject({ ground: true, what: "Scheduled times", at: expect.stringMatching(/^v\d{8}$/), who: expect.stringMatching(/^Caltrain’s timetable, from 511\. Good through \w+ \d+, \d{4}\.$/) });
  });

  it("alerts late: partly, and the row says so", () => {
    const s = sourcesFor(board(live<StationView>({ alertsAsOf: iso(560), alertsStale: true })), NOW, ON);
    expect(s).toMatchObject({ state: "partly", late: "alerts" });
    expect(s.rows[1]).toMatchObject({ state: "stale", note: "Late: there may be newer alerts than these." });
  });

  it("times late: the sentence has the copy's own clock time", () => {
    const s = sourcesFor(board(live<StationView>(fresh, { stale: true, asOf: ago(198) })), NOW, ON);
    expect(s).toMatchObject({ state: "stale", ageSeconds: 198 });
    expect(s.rows[0]!.note).toBe("Late: these delays are from 5:54:02 PM and may have changed.");
  });

  it("silent: the service answers but nothing has come from the feed", () => {
    const s = sourcesFor(board(live<StationView>(fresh, { asOf: null, stale: true })), NOW, ON);
    expect(s.state).toBe("timetable");
    expect(s.rows[0]).toMatchObject({ state: "timetable", when: "Nothing yet", note: "No live data right now. Showing the timetable until 511 answers." });
    expect(s.rows[1]!.state).toBe("live");
  });

  it("no answer yet: the timetable, with one sentence over the rows", () => {
    for (const l of [null, live<StationView>(null, { status: "connecting" })]) {
      const s = sourcesFor(board(l), NOW, ON);
      expect(s).toMatchObject({ state: "timetable", ageSeconds: null, top: "Caltrip’s live service hasn’t answered. Every time here is the timetable’s." });
      expect(s.rows.map((r) => r.note)).toEqual([undefined, undefined, undefined]);
    }
  });

  it("current, with nothing about these trains: not called live, and not called silent", () => {
    const s = sourcesFor(board(live<StationView>(fresh), false), NOW, ON);
    expect(s.state).toBe("timetable");
    expect(s.rows[0]).toMatchObject({ state: "live", when: "8 s ago", note: "Nothing about these trains right now, so their times are the timetable’s." });
  });

  it("this device's copy: says offline only when the device is", () => {
    const kept = live<StationView>(fresh, { cached: true, stale: true, asOf: ago(720), status: "fallback" });
    expect(sourcesFor(board(kept), NOW, { ...ON, online: false })).toMatchObject({ state: "offline", word: undefined, top: "You’re offline. This is the last copy this device kept; it isn’t current." });
    const s = sourcesFor(board(kept), NOW, ON);
    expect(s).toMatchObject({ state: "offline", word: "Last copy", top: "Caltrip’s live service can’t be reached. This is the last copy this device kept; it isn’t current." });
    expect(s.rows.map((r) => r.state)).toEqual(["offline", "offline", "timetable"]);
  });

  it("a recording is illustrative on every row", () => {
    const s = sourcesFor(board(live<StationView>(fresh, { source: "replay" })), NOW, ON);
    expect(s.state).toBe("illustrative");
    expect(s.rows.slice(0, 2).map((r) => [r.state, r.who])).toEqual([["illustrative", "A 511 recording"], ["illustrative", "A 511 recording"]]);
  });

  it("claims nothing the payload doesn't: no alerts row from an older service, no interval the age contradicts", () => {
    expect(brief(sourcesFor(board(live<StationView>({})), NOW, ON)).map((r) => r[1])).toEqual(["Delays and expected times", "Scheduled times"]);
    expect(sourcesFor(board(live<StationView>({ alertsAsOf: iso(800), alertsStale: false })), NOW, ON).rows[1]!.who).toBe("From 511");
  });

  it("a build with no live service has only the timetable's row", () => {
    expect(sourcesFor(board(null), NOW, { ...ON, service: false }).rows.map((r) => r.what)).toEqual(["Scheduled times"]);
  });
});

describe("a ride", () => {
  it("the calendar code didn't load: the timetable, and no claim that 511 says nothing about the train", () => {
    const s = sourcesFor({ of: "ride", live: live<TripView>(fresh), used: false, failed: true }, NOW, ON);
    expect(s).toMatchObject({ state: "timetable", late: undefined, top: undefined });
    expect(s.rows[0]).toMatchObject({ state: "live", note: "Part of this page didn’t load, so its times are the timetable’s." });
  });

  const position = { asOf: iso(14), provenance: "live" } as TripView["position"];
  const ride = (v: Partial<TripView>) => sourcesFor({ of: "ride", live: live<TripView>({ ...fresh, ...v }), used: true }, NOW, ON);
  it("the train's place has its own fix's time", () => {
    expect(brief(ride({ position }))[1]).toEqual(["live", "Where this train is", "14 s ago", "5:57:06 PM"]);
    expect(ride({ position: { ...position!, estimated: "stop-times" } }).rows[1]!.who).toBe("Estimated from 511’s stop times");
  });
  it("no position, or an old one, is said", () => {
    expect(ride({ position: null })).toMatchObject({ state: "live", rows: [{}, { state: "timetable", note: "No position from 511 right now, so the timetable places it." }, {}, {}] });
    expect(ride({ position: { ...position!, asOf: iso(700) } })).toMatchObject({ state: "partly", late: "position" });
  });
});

describe("the live map", () => {
  const sys = (system: NetworkSystemStatus["system"], o: Partial<NetworkSystemStatus> = {}): NetworkSystemStatus => ({ system, feed: "511", positions: "reported", asOf: iso(41), stale: false, vehicles: 9, everySeconds: 60, ...o });
  const systems = [sys("caltrain", { asOf: iso(14) }), sys("bart", { feed: "bart", positions: "estimated", asOf: iso(22), everySeconds: 30 }), sys("vta"), sys("muni"), sys("ferry", { positions: "none", asOf: null, vehicles: 0, note: "No live data right now", everySeconds: undefined }), sys("rail", { everySeconds: 150 })];
  const map = (o: Partial<Extract<SourcesOf, { of: "map" }>> = {}, rows = systems, l: Partial<Live> = {}): SourcesOf => ({ of: "map", live: live<NetworkView>({ systems: rows } as Partial<NetworkView>, l), systems: defaults(), setAside: false, ...o });

  it("a row for each system that is on, and Caltrain's age on the label", () => {
    const s = sourcesFor(map(), NOW, ON);
    expect(s).toMatchObject({ state: "live", ageSeconds: 14 });
    expect(s.rows.map((r) => `${r.what}: ${r.who}`).slice(0, 4)).toEqual(["Caltrain: Positions from 511", "BART: Estimated from BART’s stop times", "VTA light rail: Positions from 511", "Muni Metro: Positions from 511"]);
    const all = sourcesFor(map({ systems: { ...defaults(), ferry: true, rail: true } }), NOW, ON);
    expect(all.state).toBe("live");
    expect(all.rows[4]).toMatchObject({ what: "Ferries", when: "Nothing yet", note: "No live data right now, so none are drawn." });
    expect(all.rows[5]!.who).toBe("Positions from 511, checked every 2½ min");
  });

  it("one system late, or two", () => {
    const late = (...ids: string[]) => systems.map((r) => (ids.includes(r.system) ? { ...r, stale: true, asOf: iso(250) } : r));
    expect(sourcesFor(map({}, late("vta")), NOW, ON)).toMatchObject({ state: "partly", late: "VTA" });
    expect(sourcesFor(map({}, late("vta")), NOW, ON).rows[2]!.note).toBe("Late: these trains aren’t drawn until 511 reports again.");
    expect(sourcesFor(map({}, late("vta", "muni")), NOW, ON).late).toBe("2 sources");
  });

  it("a view set aside is stale throughout; a kept copy isn't drawn, and the card says so", () => {
    expect(sourcesFor(map({ setAside: true }), NOW, ON)).toMatchObject({ state: "stale", rows: [{ note: "Late: placed by the timetable until 511 reports again." }, {}, {}, {}, {}] });
    expect(sourcesFor(map({}, systems, { cached: true, status: "fallback" }), NOW, { ...ON, online: false }).top).toBe("You’re offline. The timetable places these trains; the rows say when each source was last heard.");
  });

  it("with every system off there is only the timetable", () => {
    const off = Object.fromEntries(Object.keys(defaults()).map((k) => [k, false])) as ReturnType<typeof defaults>;
    expect(sourcesFor(map({ systems: off }), NOW, ON)).toMatchObject({ state: "timetable", rows: [{ what: "Scheduled times" }] });
  });
});
