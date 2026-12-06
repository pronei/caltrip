import { describe, expect, it } from "vitest";
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { cardNote, setStatus, systemHow } from "./cardWords";
import { defaults, type SystemsOn } from "./systems";
import type { MapVehicle } from "../map/model";
import { ageWords, howKnownNet, otherTrainSaid, pickSaid, sinceWords, systemNote, systemOfPick, vehicleWords } from "./words";

const NOW = Date.parse("2026-11-26T18:40:00-08:00");
const iso = (t: number) => new Date(t).toISOString();
const row = (o: Partial<NetworkSystemStatus>): NetworkSystemStatus => ({ system: "bart", feed: "bart", positions: "estimated", asOf: iso(NOW), stale: false, vehicles: 38, ...o });
const V: NetworkVehicle = {
  id: "bart:1",
  system: "bart",
  line: "bart:yellow",
  alongM: 100,
  asOf: iso(NOW - 40_000),
  source: "estimated",
  next: { station: "bart:millbrae", alongM: 900, at: "2026-11-26T18:41:00-08:00" },
  destination: "Antioch",
  provenance: "live",
};
const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const only = (id: keyof SystemsOn): SystemsOn => ({ ...allOff, [id]: true });
const names: Record<string, string> = { "bart:millbrae": "Millbrae" };
const nameOf = (id: string) => names[id];

describe("a system's row in words", () => {
  it("says how many trains and where their places come from", () => {
    expect(systemNote(row({}))).toBe("38 trains · estimated from BART’s stop times");
    expect(systemNote(row({ system: "vta", feed: "511", positions: "reported", vehicles: 12 }))).toBe("12 trains · positions from 511");
    expect(systemNote(row({ system: "rail", feed: "511", positions: "reported", vehicles: 1 }))).toBe("1 train · positions from 511");
  });
  it("a silent system says so", () => {
    expect(systemNote(row({ system: "ferry", feed: "511", positions: "none", vehicles: 0, asOf: null, note: "No live data right now" }))).toBe("No live data right now");
    expect(systemNote(row({ vehicles: 0 }))).toBe("No live data right now");
    expect(systemNote(row({ stale: true, vehicles: 0 }))).toBe("No live data right now");
  });
  it("a late feed's trains are still counted, and said to be late", () => {
    expect(systemNote(row({ stale: true }))).toBe("38 trains · estimated from BART’s stop times · not current");
  });
  it("a system without positions draws its trains from the timetable", () => {
    expect(systemNote(row({ system: "ferry", feed: "511", positions: "none", vehicles: 3 }))).toBe("3 boats · from the timetable");
  });
  it("a replay is labelled illustrative", () => {
    expect(systemNote(row({}), true)).toBe("38 trains · replayed recording, illustrative");
  });
});

describe("another system's train in words", () => {
  it("says how its place is known", () => {
    expect(howKnownNet({ ...V, source: "reported" }, "511", NOW)).toBe("reported 40 seconds ago");
    expect(howKnownNet({ ...V, source: "reported", asOf: iso(NOW - 125_000) }, "511", NOW)).toBe("reported 2 minutes ago");
    expect(howKnownNet(V, "bart", NOW)).toBe("estimated from BART’s stop times");
    expect(howKnownNet(V, "511", NOW)).toBe("estimated from 511’s stop times");
    expect(howKnownNet({ ...V, source: "timetable" }, "511", NOW)).toBe("from the timetable");
    expect(howKnownNet({ ...V, provenance: "illustrative" }, "bart", NOW)).toBe("estimated from BART’s stop times, replayed (illustrative)");
  });
  it("a time from the timetable says so", () => {
    expect(otherTrainSaid({ ...V, source: "timetable" }, nameOf, "511", NOW)).toBe("BART to Antioch · next stop Millbrae, scheduled 6:41 PM · from the timetable");
  });
  it("one line: system, destination, next stop and time, source", () => {
    expect(otherTrainSaid(V, nameOf, "bart", NOW)).toBe("BART to Antioch · next stop Millbrae, expected 6:41 PM · estimated from BART’s stop times");
  });
  it("leaves out what the feed doesn't give", () => {
    expect(otherTrainSaid({ ...V, destination: undefined }, nameOf, "bart", NOW)).toBe("BART · next stop Millbrae, expected 6:41 PM · estimated from BART’s stop times");
    expect(otherTrainSaid({ ...V, next: undefined }, nameOf, "bart", NOW)).toBe("BART to Antioch · estimated from BART’s stop times");
    expect(otherTrainSaid({ ...V, next: { ...V.next!, station: "bart:nowhere" } }, nameOf, "bart", NOW)).toBe("BART to Antioch · estimated from BART’s stop times");
    expect(otherTrainSaid({ ...V, system: "vta", standing: "bart:millbrae", source: "reported" }, nameOf, "511", NOW)).toBe("VTA light rail to Antioch · at Millbrae · reported 40 seconds ago");
  });
});

describe("a system's card in words", () => {
  it("says how often each system is asked, from its own row", () => {
    expect(systemHow("caltrain", row({ system: "caltrain", feed: "511", everySeconds: 60 }))).toBe("Positions from 511, about every minute");
    expect(systemHow("bart", row({ everySeconds: 30 }))).toBe("BART’s stop times, about every 30 seconds");
    expect(systemHow("caltrain", row({ system: "caltrain", feed: "511", everySeconds: 180 }))).toBe("Positions from 511, about every 3 minutes");
    expect(systemHow("ferry", row({ system: "ferry", feed: "511", everySeconds: 60 }))).toBe("Positions from 511, about every minute; the timetable when it has none");
    expect(systemHow("rail", row({ system: "rail", feed: "511", everySeconds: 60 }))).toBe("Positions from 511 for a few trains; the rest from the timetable");
  });
  it("leaves the interval out when the service doesn't give one", () => {
    expect(systemHow("vta", row({ system: "vta", feed: "511", everySeconds: undefined }))).toBe("Positions from 511");
    expect(systemHow("muni", undefined)).toBe("Positions from 511");
    expect(systemHow("bart", row({ everySeconds: undefined }))).toBe("BART’s stop times");
    expect(systemHow("ferry", undefined)).toBe("Positions from 511; the timetable when it has none");
  });
  it("without a row, says what it is given instead, and with one, ignores it", () => {
    expect(systemHow("bart", undefined, false, "No live data right now")).toBe("No live data right now");
    expect(systemHow("bart", undefined, true, "No live data right now")).toBe("No live data right now");
    expect(systemHow("bart", row({ everySeconds: 30 }), false, "No live data right now")).toBe("BART’s stop times, about every 30 seconds");
  });
  it("a replay says it is one, on its own clock", () => {
    expect(systemHow("bart", row({ feed: "replay", everySeconds: 30 }), true)).toBe("A replayed 511 recording, on its clock");
  });
  it("a card's note covers off, missing, quiet and no live data", () => {
    expect(cardNote("ferry", { on: false, missing: false })).toBe("Off · San Francisco Bay Ferry, Golden Gate Ferry");
    expect(cardNote("rail", { on: false, missing: false })).toBe("Off · ACE, Capitol Corridor");
    expect(cardNote("bart", { on: false, missing: false, status: row({}) })).toBe("Off");
    expect(cardNote("bart", { on: true, missing: true })).toBe("Not in this week's data");
    expect(cardNote("ferry", { on: true, missing: false, status: row({ system: "ferry", feed: "511", positions: "reported", vehicles: 0 }) })).toBe("On · no boats running right now");
    expect(cardNote("rail", { on: true, missing: false, status: row({ system: "rail", feed: "511", positions: "reported", vehicles: 0 }) })).toBe("On · no trains running right now");
    expect(cardNote("vta", { on: true, missing: false, status: row({ system: "vta", feed: "511", positions: "reported", vehicles: 0 }) })).toBe("On · nothing running right now");
    expect(cardNote("muni", { on: true, missing: false, status: row({ system: "muni", positions: "none", asOf: null, vehicles: 0 }) })).toBe("No live data right now");
    expect(cardNote("bart", { on: true, missing: false, status: row({ stale: true, vehicles: 0 }) })).toBe("No live data right now");
    expect(cardNote("vta", { on: true, missing: false })).toBe("No live data right now");
  });
  it("a quiet ferry card gives the next sailing when the service sends one, and stops short when it doesn't", () => {
    const quiet = row({ system: "ferry", feed: "511", positions: "reported", vehicles: 0 });
    const format = () => "6:25 AM";
    expect(cardNote("ferry", { on: true, missing: false, status: { ...quiet, nextAt: "2026-12-02T06:25:00-08:00" }, format }))
      .toBe("On · no boats running right now. Next sailing 6:25 AM, by the timetable");
    expect(cardNote("ferry", { on: true, missing: false, status: quiet })).toBe("On · no boats running right now");
    expect(cardNote("ferry", { on: true, missing: false, status: quiet, format })).toBe("On · no boats running right now");
  });
  it("a quiet regional rail card gives its next train; BART, VTA and Muni have no timetable to give", () => {
    const quiet = (system: NetworkSystemStatus["system"]) => row({ system, feed: "511", positions: "reported", vehicles: 0, nextAt: "2026-12-02T05:42:00-08:00" });
    const format = () => "5:42 AM";
    expect(cardNote("rail", { on: true, missing: false, status: quiet("rail"), format })).toBe("On · no trains running right now. Next 5:42 AM, by the timetable");
    expect(cardNote("vta", { on: true, missing: false, status: quiet("vta"), format })).toBe("On · nothing running right now");
    // A silent feed is no live data, timetable or not: the next departure is only for a quiet one.
    expect(cardNote("ferry", { on: true, missing: false, status: { ...quiet("ferry"), positions: "none", asOf: null }, format })).toBe("No live data right now");
  });
  it("says when one system or none is on, and nothing otherwise", () => {
    expect(setStatus(only("bart"))).toBe("Only BART is on, so each of its lines is drawn in its own colour. Switch another system on and each system goes back to one colour.");
    expect(setStatus(only("rail"))).toBe("Only Regional rail is on, so each of its lines is drawn in its own colour. Switch another system on and each system goes back to one colour.");
    expect(setStatus(only("ferry"))).toBe("Only Ferries are on, so each of their routes is drawn in its own colour. Switch another system on and each system goes back to one colour.");
    expect(setStatus(allOff)).toBe("Every system is off. The map shows streets and water only.");
    expect(setStatus(defaults())).toBe("");
    expect(setStatus({ ...allOff, bart: true, muni: true })).toBe("");
  });
  it("a card with trains says what its row says", () => {
    expect(cardNote("bart", { on: true, missing: false, status: row({}) })).toBe("38 trains · estimated from BART’s stop times");
    expect(cardNote("bart", { on: true, missing: false, status: row({}), replay: true })).toBe("38 trains · replayed recording, illustrative");
  });
});

describe("how old, in words", () => {
  const ago = (s: number) => iso(NOW - s * 1000);
  it("just now under 5 seconds, then seconds, then whole minutes", () => {
    expect([0, 4, 5, 1, 59, 60, 61, 119, 540].map((s) => ageWords(ago(s), NOW))).toEqual([
      "just now", "just now", "5 seconds ago", "just now", "59 seconds ago", "1 minute ago", "1 minute ago", "1 minute ago", "9 minutes ago",
    ]);
  });
  it("one second, one minute: no plural", () => {
    expect(sinceWords(ago(1), NOW)).toBe("1 second");
    expect(sinceWords(ago(60), NOW)).toBe("1 minute");
    expect(sinceWords(ago(540), NOW)).toBe("9 minutes");
  });
  it("never negative: a time ahead of the clock is just now", () => {
    expect(ageWords(iso(NOW + 30_000), NOW)).toBe("just now");
  });
  it("nothing when there is no time to go by", () => {
    expect(ageWords(null, NOW)).toBeNull();
    expect(ageWords("not a time", NOW)).toBeNull();
    expect(sinceWords(undefined, NOW)).toBeNull();
  });
});

describe("what the pane says about the pick", () => {
  const T: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: iso(NOW), provenance: "live", service: "local", direction: "sb", boarding: false };
  it("picking a Caltrain train names its direction, service and number", () => {
    expect(pickSaid("pick", { kind: "train", train: T })).toBe("Following southbound Local 150");
    expect(pickSaid("pick", { kind: "train", train: { ...T, train: 522, service: "express", direction: "nb" } })).toBe("Following northbound Express 522");
  });
  it("picking another system's train says it as its card does", () => {
    expect(pickSaid("pick", { kind: "other", vehicle: V })).toBe("Following a BART train");
    expect(pickSaid("pick", { kind: "other", vehicle: { ...V, system: "vta" } })).toBe("Following a VTA light rail train");
  });
  it("stopping names the number, or this train for another system's", () => {
    expect(pickSaid("stop", { kind: "train", train: T })).toBe("Stopped following the 150");
    expect(pickSaid("stop", { kind: "other", vehicle: V })).toBe("Stopped following this train");
    expect(pickSaid("stop", { kind: "missing", id: "9999" })).toBe("Stopped following the 9999");
    expect(pickSaid("stop", { kind: "missing", id: "bart:1" })).toBe("Stopped following this train");
  });
  it("ferries are boats, said as the card says them", () => {
    const boat = { ...V, id: "ferry:SB:1", system: "ferry" as const, line: "ferry:oa" };
    expect(pickSaid("pick", { kind: "other", vehicle: boat })).toBe("Following a ferry");
    expect(pickSaid("stop", { kind: "other", vehicle: boat })).toBe("Stopped following this boat");
    expect(pickSaid("stop", { kind: "missing", id: "ferry:SB:1" })).toBe("Stopped following this boat");
    expect(pickSaid("pick", { kind: "missing", id: "ferry:SB:1" })).toBe("Following this boat");
  });
  it("the sentence when a system switched off lets its train go, and the card's title: ferries plural, the rest singular", () => {
    expect(vehicleWords("ferry")).toEqual({ title: "Ferry", a: "a ferry", this: "this boat", off: "Ferries are off, so the boat is no longer followed." });
    expect(vehicleWords("bart")).toEqual({ title: "BART train", a: "a BART train", this: "this train", off: "BART is off, so its train is no longer followed." });
    expect(vehicleWords("caltrain").off).toBe("Caltrain is off, so its train is no longer followed.");
    expect(vehicleWords("rail").title).toBe("Regional rail train");
  });
  it("a pick's id names its system, drawn or not", () => {
    expect(systemOfPick("150")).toBe("caltrain");
    expect(systemOfPick("bart:1973133")).toBe("bart");
    expect(systemOfPick("vta:SC:4043092")).toBe("vta");
    expect(systemOfPick("ferry:SB:1")).toBe("ferry");
    expect(systemOfPick("subway:1")).toBeNull();
  });
  it("a pick that isn't running is still named; nothing picked says nothing", () => {
    expect(pickSaid("pick", { kind: "missing", id: "9999" })).toBe("Following the 9999");
    expect(pickSaid("pick", { kind: "missing", id: "bart:1" })).toBe("Following this train");
    expect(pickSaid("pick", { kind: "none" })).toBe("");
    expect(pickSaid("stop", { kind: "none" })).toBe("");
  });
});
