import { describe, expect, it } from "vitest";
import type { LiveAlert } from "@caltrip/data/live/browser";
import { alertsFrom, alertTopic, groupAlerts, onRide, onTrip, staleWords, stationNotices, trainsAhead, whereLabel } from "./alerts";
import { routeStatus } from "./hero";

// Alert shapes as the live service sends them; the text is made up for the tests. The elevator is the evening
// recording's real one (services/live/testdata/evening).
const alert = (id: string, affects: Partial<LiveAlert["affects"]>, severity: LiveAlert["severity"] = "minor"): LiveAlert => ({
  id, severity, title: id, body: "b", startsAt: "2026-10-29T11:18:04Z", provenance: "live",
  affects: { stationIds: [], trainNumbers: [], routeIds: [], ...affects },
});
const elevator = alert("smt", { stationIds: ["san-mateo"], elevators: [{ id: "SMT-01-NB", stationId: "san-mateo", name: "San Mateo Northbound" }] });
const atPA = alert("pa", { stationIds: ["palo-alto"] }, "major");
const t154 = alert("t154", { trainNumbers: [154] });
const t999 = alert("t999", { trainNumbers: [999] });
const line = alert("line", { agencyWide: true }, "info");
const express = alert("express", { routeIds: ["Express"] });
const planned = alert("fares", { agencyWide: true }, "planned");
const all = [elevator, atPA, t154, t999, line, express, planned];
const pair = { from: "san-francisco", to: "palo-alto" };
const NAMES: Record<string, string> = { "san-mateo": "San Mateo", "palo-alto": "Palo Alto", hillsdale: "Hillsdale", belmont: "Belmont" };
const name = (id: string) => NAMES[id] ?? id;

describe("on your trips", () => {
  it("is either station, a train serving the pair, or the whole line; never planned work", () => {
    expect(all.filter((a) => onTrip(a, pair, [154, 156])).map((a) => a.id)).toEqual(["pa", "t154", "line"]);
    expect(onTrip(elevator, { from: "san-mateo", to: "palo-alto" }, [])).toBe(true);
  });

  it("groups the rest as across the line and planned, most severe first", () => {
    const g = groupAlerts(all, pair, [154]);
    expect(g.mine.map((a) => a.id)).toEqual(["pa", "t154", "line"]);
    expect(g.line.map((a) => a.id)).toEqual(["express", "smt", "t999"]);
    expect(g.planned.map((a) => a.id)).toEqual(["fares"]);
  });

  it("counts trains within three hours", () => {
    const at = new Date("2026-10-22T17:57:00-07:00");
    const trip = (train: number, mins: number) => ({ train, departsAt: at.getTime() + mins * 60_000 });
    expect(trainsAhead([trip(154, 5), trip(156, 35), trip(154, 1440), trip(158, 181)], at)).toEqual([154, 156]);
  });

  it("agrees with the Alerts page: Now's status strip counts what \"On your trips\" lists", () => {
    const strip = routeStatus(all, pair, [154]);
    const { mine, line: rest } = groupAlerts(all, pair, [154]);
    expect(strip.headline).toBe(`Your route: ${mine.length} alerts from 511`);
    expect(strip.status).toBe("major");
    // "Across the line" is the most severe current alert not on the trip, as the Alerts page lists them first.
    expect(strip.elsewhere).toBe(`Across the line: ${rest[0]!.title}`);
  });

  it("sees an alert that names only the destination station (#113)", () => {
    // The evening recording's one alert, San Mateo's northbound elevator, with San Francisco → San Mateo saved: the
    // origin's station stream never carries it; the line-wide alerts do.
    const sfToSM = { from: "san-francisco", to: "san-mateo" };
    expect(routeStatus([elevator], sfToSM, [])).toMatchObject({ status: "ok", headline: "Your route: 1 elevator alert from 511", elsewhere: "Across the line: nothing right now" });
    // The destination's own alert counts as a delay when it is one, and colours the strip by its severity.
    expect(routeStatus([atPA, t999], pair, [154])).toMatchObject({ status: "major", headline: "Your route: 1 alert from 511", elsewhere: "Across the line: t999" });
    expect(routeStatus([t999, planned], pair, [154])).toMatchObject({ status: "ok", headline: "Your route: no alerts from 511" });
  });

  it("never calls an elevator outage a delay (#119)", () => {
    expect(alertTopic(elevator)).toBe("Elevator");
    expect(alertTopic({ ...t154, effect: "accessibility-issue" })).toBe("Accessibility");
    expect(alertTopic(t154)).toBeUndefined();
    const sm = { from: "san-mateo", to: "palo-alto" };
    expect(routeStatus([elevator], sm, [])).toMatchObject({ status: "ok", headline: "Your route: 1 elevator alert from 511" });
    expect(routeStatus([elevator, t154], sm, [154])).toMatchObject({ status: "minor", headline: "Your route: 2 alerts from 511" });
  });
});

describe("on one ride", () => {
  const ride = { ...pair, train: 154, direction: "sb" as const, route: "Local Weekday", today: true };
  const run = { starts: Date.parse("2026-10-29T18:25:00-07:00"), ends: Date.parse("2026-10-29T19:20:00-07:00") };
  const ids = (alerts: LiveAlert[], r = {}) => alerts.filter((a) => onRide(a, { ...ride, run, ...r })).map((a) => a.id);
  const lift = (side: string) => ({ ...elevator, id: side, affects: { ...elevator.affects, elevators: [{ id: "x", stationId: "san-mateo", name: `San Mateo ${side}` }] } });
  it("is Now's rule for its two stations and its train, and its route", () => {
    expect(ids(all)).toEqual(["pa", "t154", "line"]);
    expect(ids([express], { route: "Express" })).toEqual(["express"]);
  });
  it("leaves out the elevator to the other direction's platform", () => {
    const sm = { to: "san-mateo" };
    expect(ids([lift("Northbound"), lift("Southbound"), lift("Concourse")], sm)).toEqual(["Southbound", "Concourse"]);
    expect(ids([lift("Northbound")], { ...sm, direction: "nb" })).toEqual(["Northbound"]);
    // Named for the station and an elevator: the other elevator doesn't decide.
    expect(ids([{ ...lift("Northbound"), affects: { ...lift("Northbound").affects, stationIds: ["san-mateo", "palo-alto"] } }])).toEqual(["Northbound"]);
  });
  it("leaves out what is over before the run, and today's word on a train that runs another day", () => {
    expect(ids([{ ...atPA, endsAt: "2026-10-29T20:00:00Z" }])).toEqual([]);
    expect(ids([atPA, t154], { today: false })).toEqual(["pa"]);
  });
});

describe("Now's strip from an old copy of the alerts (#157)", () => {
  const now = new Date("2026-10-29T18:00:00Z");
  const ago = (min: number) => now.getTime() - min * 60_000;
  it("never shows the OK mark, and says how old before anything else", () => {
    expect(routeStatus([], pair, [154], { asOf: ago(12), cached: false, now })).toEqual({ status: "unknown", headline: "Your route: no alerts from 511", elsewhere: "Stale · 12 min · Across the line: nothing right now" });
    expect(routeStatus([t999], pair, [154], { asOf: ago(125), cached: true, now })).toMatchObject({
      status: "unknown", elsewhere: "Stale · 125 min · this device's last copy · Across the line: t999",
    });
  });
  it("keeps the colour of the alerts it does hold", () => {
    expect(routeStatus([atPA], pair, [], { asOf: ago(3), cached: false, now })).toMatchObject({ status: "major", headline: "Your route: 1 alert from 511", elsewhere: "Stale · 3 min · Across the line: nothing right now" });
  });
  it("says only \"Stale\" when the copy's age isn't known", () => {
    expect(routeStatus([], pair, [154], { asOf: null, cached: false, now })).toMatchObject({ status: "unknown", elsewhere: "Stale · Across the line: nothing right now" });
  });
  it("is unchanged while the alerts are current", () => {
    expect(routeStatus([], pair, [154])).toMatchObject({ status: "ok", elsewhere: "Across the line: nothing right now" });
  });
});

describe("Now's strip keeps its height (#135)", () => {
  it("always has its second line, so it is the height Now holds for it", () => {
    for (const alerts of [[], [t999], [atPA], [elevator], [planned]]) expect(routeStatus(alerts, pair, [154]).elsewhere).toMatch(/^Across the line: /);
    expect(routeStatus([planned], pair, [154]).elsewhere).toBe("Across the line: nothing right now");
  });
});

describe("where an alert applies", () => {
  it("names the elevator, stations, trains, routes or the whole line", () => {
    expect(whereLabel(elevator, name)).toBe("Elevator at San Mateo, northbound");
    expect(whereLabel(alert("x", { stationIds: ["hillsdale", "belmont", "san-mateo"] }), name)).toBe("Hillsdale, Belmont and San Mateo");
    expect(whereLabel(t154, name)).toBe("Train 154");
    expect(whereLabel(alert("x", { trainNumbers: [154, 156] }), name)).toBe("Trains 154 and 156");
    expect(whereLabel(express, name)).toBe("Express trains");
    expect(whereLabel(line, name)).toBe("Whole line");
    expect(whereLabel(alert("x", {}), name)).toBe("Whole line");
  });

  it("gives a station its own notices: about it, not a train, not planned", () => {
    const atSM = [elevator, alert("t-at-sm", { stationIds: ["san-mateo"], trainNumbers: [154] }), alert("later", { stationIds: ["san-mateo"] }, "planned")];
    expect(stationNotices(atSM, "san-mateo").map((a) => a.id)).toEqual(["smt"]);
    expect(stationNotices(atSM, "hillsdale")).toEqual([]);
  });
});

describe("how old a view's alerts are (#158)", () => {
  const now = new Date("2026-10-29T18:00:00Z");
  const live = { cached: false, status: "live" as const, source: "511" as const };
  it("says nothing more than the source while the service says they're current", () => {
    expect(alertsFrom({ ...live, view: { alertsAsOf: "2026-10-29T17:57:00Z", alertsStale: false } }, now)).toBe("From 511");
  });
  it("words an old copy as the hero words stale times, from the alerts' own asOf", () => {
    expect(alertsFrom({ ...live, view: { alertsAsOf: "2026-10-29T15:55:00Z", alertsStale: true } }, now)).toBe("From 511 · Stale · 125 min");
    expect(alertsFrom({ ...live, view: { alertsAsOf: null, alertsStale: true } }, now)).toBe("From 511 · Stale");
    expect(alertsFrom({ ...live, cached: true, status: "fallback", view: { alertsAsOf: "2026-10-29T17:48:00Z", alertsStale: false } }, now)).toBe("This device's last copy from 511 · Stale · 12 min");
    expect(alertsFrom({ ...live, status: "reconnecting", view: { alertsAsOf: "2026-10-29T17:59:30Z", alertsStale: false } }, now)).toBe("From 511 · Stale · 30 s");
    expect(alertsFrom({ ...live, source: "replay", view: { alertsAsOf: "2026-10-29T17:50:00Z", alertsStale: true } }, now)).toBe("From a replayed 511 recording · Stale · 10 min");
  });
  it("claims no age from a service that doesn't send one, unless the connection is lost", () => {
    expect(alertsFrom({ ...live, view: {} }, now)).toBe("From 511");
    expect(alertsFrom({ ...live, status: "reconnecting", view: {} }, now)).toBe("From 511 · Stale");
    expect(staleWords(undefined, now)).toBe("Stale");
  });
});
