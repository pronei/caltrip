import { describe, expect, it } from "vitest";
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { cardNote, setStatus, systemHow } from "./cardWords";
import { lineCards } from "./pane/LineChips";
import { defaults, type SystemsOn } from "./systems";
import type { MapVehicle } from "../map/model";
import { ageWords, HHMM, howKnownNet, otherTrainParts, pickSaid, sinceWords, systemNote, systemOfPick, vehicleWords } from "./words";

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
const names: Record<string, string> = {
  "bart:millbrae": "Millbrae", "bart:union-city": "Union City", "bart:south-hayward": "South Hayward",
  "vta:great-america": "Great America", "vta:lick-mill": "Lick Mill", "ferry:oakland": "Oakland", "ferry:sf": "San Francisco Ferry Building",
};
const nameOf = (id: string) => names[id];
const lines: Record<string, { name: string; color: string }> = {
  "bart:green": { name: "Green", color: "#339933" }, "vta:orange-line": { name: "Orange Line", color: "#cc6600" }, "ferry:oa": { name: "Oakland & Alameda", color: "#4fab47" },
};
const lineOf = (id: string): { name: string; color: string } | undefined => lines[id];
/** Board 27's train: a BART Green line train to Daly City between Union City and South Hayward, 20 seconds old. */
const GREEN: NetworkVehicle = {
  id: "bart:2", system: "bart", line: "bart:green", alongM: 500, asOf: iso(NOW - 20_000), source: "estimated", destination: "Daly City",
  prev: { station: "bart:union-city", alongM: 0, at: "2026-11-26T18:37:00-08:00" }, next: { station: "bart:south-hayward", alongM: 900, at: "2026-11-26T18:41:00-08:00" }, provenance: "live",
};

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
  it("says how its place is known, and how old an estimate is", () => {
    expect(howKnownNet({ ...V, source: "reported" }, "511", NOW)).toBe("reported 40 seconds ago");
    expect(howKnownNet({ ...V, source: "reported", asOf: iso(NOW - 125_000) }, "511", NOW)).toBe("reported 2 minutes ago");
    expect(howKnownNet(V, "bart", NOW)).toBe("estimated from BART’s stop times, 40 seconds ago");
    expect(howKnownNet({ ...V, asOf: "" }, "511", NOW)).toBe("estimated from 511’s stop times");
    expect(howKnownNet({ ...V, source: "timetable" }, "511", NOW)).toBe("from the timetable");
    expect(howKnownNet({ ...V, provenance: "illustrative" }, "bart", NOW)).toBe("estimated from BART’s stop times, 40 seconds ago, replayed (illustrative)");
  });
});

describe("another system's picked train, in parts (the card, the glance, and #205's hover card)", () => {
  it("board 27: the system, the line and where it goes; between two stops; estimated, with its age; the next stop, about", () => {
    expect(otherTrainParts(GREEN, nameOf, lineOf, "bart", NOW)).toEqual({
      title: "BART · Green line to Daly City",
      where: "between Union City and South Hayward",
      how: "estimated from BART’s stop times, 20 seconds ago",
      next: { station: "South Hayward", at: "18:41", estimate: true },
    });
  });
  it("VTA light rail: the system's full name, and a line that names itself as a line keeps its name", () => {
    const vta: NetworkVehicle = { ...GREEN, id: "vta:1", system: "vta", line: "vta:orange-line", source: "reported", destination: "Alum Rock", prev: { ...GREEN.prev!, station: "vta:great-america" }, next: { ...GREEN.next!, station: "vta:lick-mill" } };
    expect(otherTrainParts(vta, nameOf, lineOf, "511", NOW)).toEqual({
      title: "VTA light rail · Orange Line to Alum Rock",
      where: "between Great America and Lick Mill",
      how: "reported 20 seconds ago",
      next: { station: "Lick Mill", at: "18:41", estimate: true },
    });
  });
  it("a ferry is a Ferry, standing at its stop; a time from the timetable isn't an estimate", () => {
    const boat: NetworkVehicle = { ...GREEN, id: "ferry:SB:1", system: "ferry", line: "ferry:oa", source: "timetable", destination: "San Francisco", standing: "ferry:oakland", prev: undefined, next: { ...GREEN.next!, station: "ferry:sf" } };
    expect(otherTrainParts(boat, nameOf, lineOf, "511", NOW)).toEqual({
      title: "Ferry · Oakland & Alameda to San Francisco",
      where: "at Oakland",
      how: "from the timetable",
      next: { station: "San Francisco Ferry Building", at: "18:41", estimate: false },
    });
  });
  it("leaves out what the view doesn't give, and invents nothing", () => {
    const parts = (v: Partial<NetworkVehicle>, line: (id: string) => { name: string } | undefined = lineOf) => otherTrainParts({ ...GREEN, ...v }, nameOf, line, "bart", NOW);
    expect(parts({ destination: undefined }).title).toBe("BART · Green line");
    expect(parts({}, () => undefined).title).toBe("BART to Daly City");
    expect(parts({ destination: undefined }, () => undefined).title).toBe("BART train");
    expect(parts({ system: "ferry", line: "ferry:x", destination: undefined }, () => undefined).title).toBe("Ferry");
    expect(parts({ prev: undefined }).where).toBeNull();
    expect(parts({ next: undefined }).where).toBeNull();
    expect(parts({ next: undefined }).next).toBeNull();
    expect(parts({ next: { ...GREEN.next!, station: "bart:nowhere" } }).next).toBeNull();
    expect(parts({ next: { ...GREEN.next!, at: "soon" } }).next).toEqual({ station: "South Hayward", at: null, estimate: true });
  });
  it("a BART line already named as a line isn't said twice", () => {
    expect(otherTrainParts(GREEN, nameOf, () => ({ name: "Green Line", color: "" }), "bart", NOW).title).toBe("BART · Green Line to Daly City");
    expect(otherTrainParts(GREEN, nameOf, () => ({ name: "Green line", color: "" }), "bart", NOW).title).toBe("BART · Green line to Daly City");
  });
  it("a line with no name of its own in the data is left out, not guessed", () => {
    expect(otherTrainParts(GREEN, nameOf, () => ({ name: "", color: "" }), "bart", NOW).title).toBe("BART to Daly City");
  });
});

describe("a system's card in words", () => {
  it("says how often each system is asked, from its own row", () => {
    expect(systemHow("caltrain", row({ system: "caltrain", feed: "511", everySeconds: 60 }))).toBe("Positions from 511, about every minute");
    expect(systemHow("bart", row({ everySeconds: 30 }))).toBe("BART’s stop times, about every 30 seconds");
    expect(systemHow("caltrain", row({ system: "caltrain", feed: "511", everySeconds: 180 }))).toBe("Positions from 511, about every 3 minutes");
  });
  it("Ferries and Regional rail say how often they are asked, and that what 511 doesn't report isn't drawn", () => {
    // Nothing places a ferry or a regional train that 511 doesn't report: the service's only timetable places are Caltrain's.
    expect(systemHow("ferry", row({ system: "ferry", feed: "511", everySeconds: 60 }))).toBe("Positions from 511, about every minute; boats 511 doesn’t report aren’t drawn");
    expect(systemHow("rail", row({ system: "rail", feed: "511", everySeconds: 60 }))).toBe("Positions from 511, about every minute; trains 511 doesn’t report aren’t drawn");
    expect(systemHow("ferry", row({ system: "ferry", feed: "511", everySeconds: 150 }))).toBe("Positions from 511, about every 3 minutes; boats 511 doesn’t report aren’t drawn");
  });
  it("leaves the interval out when the service doesn't give one", () => {
    expect(systemHow("vta", row({ system: "vta", feed: "511", everySeconds: undefined }))).toBe("Positions from 511");
    expect(systemHow("muni", undefined)).toBe("Positions from 511");
    expect(systemHow("bart", row({ everySeconds: undefined }))).toBe("BART’s stop times");
    expect(systemHow("ferry", undefined)).toBe("Positions from 511; boats 511 doesn’t report aren’t drawn");
    expect(systemHow("rail", row({ system: "rail", feed: "511", everySeconds: undefined }))).toBe("Positions from 511; trains 511 doesn’t report aren’t drawn");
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
    // Off, a system counts its lines (WP32); one given none says only that.
    expect(cardNote("ferry", { on: false, missing: false, lines: { of: 12 } })).toBe("Off · 12 routes");
    expect(cardNote("rail", { on: false, missing: false, lines: { of: 2 } })).toBe("Off · 2 lines");
    expect(cardNote("ferry", { on: false, missing: false })).toBe("Off");
    expect(cardNote("bart", { on: false, missing: false, status: row({}) })).toBe("Off");
    expect(cardNote("bart", { on: true, missing: true })).toBe("Not in this week’s data");
    expect(cardNote("muni", { on: true, missing: false, status: row({ system: "muni", positions: "none", asOf: null, vehicles: 0 }) })).toBe("No live data right now");
    expect(cardNote("bart", { on: true, missing: false, status: row({ stale: true, vehicles: 0 }) })).toBe("No live data right now");
    expect(cardNote("vta", { on: true, missing: false })).toBe("No live data right now");
  });
  it("a fresh feed with no trains on it says only that it has no positions, never that nothing runs", () => {
    // Zero positions isn't zero running: one poll had 6 ferry trips with positions against 14 with predictions.
    const quiet = (system: NetworkSystemStatus["system"]) => row({ system, feed: "511", positions: "reported", vehicles: 0 });
    for (const id of ["vta", "muni", "ferry", "rail"] as const) expect(cardNote(id, { on: true, missing: false, status: quiet(id) }), id).toBe("On · no positions from 511 right now");
    // BART is placed from its own stop times.
    expect(cardNote("bart", { on: true, missing: false, status: row({ vehicles: 0 }) })).toBe("On · no trains in BART’s stop times right now");
  });
  it("a quiet ferry card gives the next sailing when the service sends one, and stops short when it doesn't", () => {
    const quiet = row({ system: "ferry", feed: "511", positions: "reported", vehicles: 0 });
    const format = () => "6:25 AM";
    expect(cardNote("ferry", { on: true, missing: false, status: { ...quiet, nextAt: "2026-12-02T06:25:00-08:00" }, format, now: NOW }))
      .toBe("On · no positions from 511 right now. Next sailing 6:25 AM, by the timetable");
    expect(cardNote("ferry", { on: true, missing: false, status: quiet, now: NOW })).toBe("On · no positions from 511 right now");
    expect(cardNote("ferry", { on: true, missing: false, status: quiet, format, now: NOW })).toBe("On · no positions from 511 right now");
  });
  it("the next departure is said only while it is still ahead of the page's clock", () => {
    // A view held while the stream is down keeps its nextAt: once the page's clock passes it, the note stops short.
    const at = "2026-12-02T06:25:00-08:00";
    const quiet = row({ system: "ferry", feed: "511", positions: "reported", vehicles: 0, nextAt: at });
    const format = () => "6:25 AM";
    const note = (now?: number) => cardNote("ferry", { on: true, missing: false, status: quiet, format, now });
    expect(note(Date.parse(at) - 60_000)).toBe("On · no positions from 511 right now. Next sailing 6:25 AM, by the timetable");
    expect(note(Date.parse(at))).toBe("On · no positions from 511 right now");
    expect(note(Date.parse(at) + 60_000)).toBe("On · no positions from 511 right now");
    // No clock to judge it by: nothing is said about it.
    expect(note(undefined)).toBe("On · no positions from 511 right now");
  });
  it("a quiet regional rail card gives its next train; BART, VTA and Muni have no timetable to give", () => {
    const quiet = (system: NetworkSystemStatus["system"]) => row({ system, feed: "511", positions: "reported", vehicles: 0, nextAt: "2026-12-02T05:42:00-08:00" });
    const format = () => "5:42 AM";
    expect(cardNote("rail", { on: true, missing: false, status: quiet("rail"), format, now: NOW })).toBe("On · no positions from 511 right now. Next 5:42 AM, by the timetable");
    expect(cardNote("vta", { on: true, missing: false, status: quiet("vta"), format, now: NOW })).toBe("On · no positions from 511 right now");
    // A silent feed is no live data, timetable or not: the next departure is only for a quiet one.
    expect(cardNote("ferry", { on: true, missing: false, status: { ...quiet("ferry"), positions: "none", asOf: null }, format, now: NOW })).toBe("No live data right now");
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
  it("a card of a system with several lines counts them first, and with some off counts the drawn lines' trains (board 27)", () => {
    const all = { of: 6 };
    expect(cardNote("bart", { on: true, missing: false, status: row({}), lines: all })).toBe("6 lines · 38 trains · estimated from BART’s stop times");
    expect(cardNote("ferry", { on: true, missing: false, status: row({ system: "ferry", feed: "511", positions: "reported", vehicles: 7 }), lines: { of: 12 } })).toBe("12 routes · 7 boats · positions from 511");
    expect(cardNote("vta", { on: true, missing: false, status: row({ system: "vta", feed: "511", positions: "reported", vehicles: 0 }), lines: { of: 4 } })).toBe("4 lines · no positions from 511 right now");
    expect(cardNote("muni", { on: true, missing: false, lines: { of: 6 } })).toBe("6 lines · No live data right now");
    // Some off: the line switches' chunk (pane/LineChips.tsx › lineCards) gives the words before the count and the row
    // counting the drawn lines' trains, from the view's vehicles; cardNote says them as the others.
    const BART6 = ["blue", "green", "orange", "red", "yellow", "grey"].map((n) => ({ id: `bart:${n}`, name: n, color: "#000" }));
    const on = (n: number, line: string) => Array.from({ length: n }, () => ({ system: "bart" as const, line }));
    const view = [...on(20, "bart:blue"), ...on(11, "bart:red"), ...on(1, "bart:green"), ...on(6, "bart:yellow")];
    const note = (off: string[], vehicles: typeof view | null = view, status: NetworkSystemStatus | null = row({}), heard?: "waiting") => {
      const c = lineCards(new Set(off), () => {}, vehicles)("bart", "BART", BART6, true, status ?? undefined);
      return cardNote("bart", { on: true, missing: false, status: c.status, heard, lines: { of: 6, some: c.some } });
    };
    expect(note([])).toBe("6 lines · 38 trains · estimated from BART’s stop times");
    expect(note(["bart:green", "bart:yellow", "bart:orange"])).toBe("3 of 6 lines · 31 trains · estimated from BART’s stop times");
    expect(note(["bart:blue", "bart:red", "bart:yellow", "bart:grey", "bart:orange"])).toBe("1 of 6 lines · 1 train · estimated from BART’s stop times");
    // No trains on the lines drawn, on a fresh feed: it has none there, never that nothing runs.
    expect(note(["bart:blue", "bart:red", "bart:yellow", "bart:green", "bart:grey"])).toBe("1 of 6 lines · no trains in BART’s stop times right now");
    // No view yet: the row's own count; no row yet: what the page has heard.
    expect(note(["bart:green"], null)).toBe("5 of 6 lines · 38 trains · estimated from BART’s stop times");
    expect(note(["bart:green"], view, null, "waiting")).toBe("5 of 6 lines · Getting live data…");
  });
  it("the line switches give chips only to a system with more than one line, and count nothing while every line is drawn", () => {
    const two = [{ id: "rail:ace", name: "ACE", color: "#000" }, { id: "rail:cc", name: "Capitol Corridor", color: "#111" }];
    const cards = lineCards(new Set(["rail:cc"]), () => {}, []);
    expect(cards("rail", "Regional rail", two, true).chips).toBeTruthy();
    expect(cards("rail", "Regional rail", two.slice(0, 1), true).chips).toBeUndefined();
    // Off, or with every line drawn, no "M of": the count alone.
    expect(cards("rail", "Regional rail", two, false).some).toBeUndefined();
    expect(lineCards(new Set(), () => {}, [])("rail", "Regional rail", two, true, row({ system: "rail" }))).toMatchObject({ some: undefined, status: row({ system: "rail" }) });
  });
  it("off, a card counts its lines or routes in place of its operators; one line isn't counted", () => {
    expect(cardNote("bart", { on: false, missing: false, status: row({}), lines: { of: 6 } })).toBe("Off · 6 lines");
    expect(cardNote("ferry", { on: false, missing: false, lines: { of: 12 } })).toBe("Off · 12 routes");
    expect(cardNote("rail", { on: false, missing: false, lines: { of: 2 } })).toBe("Off · 2 lines");
    expect(cardNote("caltrain", { on: false, missing: false, lines: { of: 1 } })).toBe("Off");
    expect(cardNote("bart", { on: true, missing: true, lines: { of: 6 } })).toBe("Not in this week’s data");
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
  it("on Lines, where the view gives the line, picking says board 29's sentence; without it, today's", () => {
    const lineOf = (id: string) => ({ "bart:green": { name: "Green" }, "muni:n": { name: "N" }, "ferry:oa": { name: "Oakland Alameda Water Shuttle" } })[id];
    expect(pickSaid("pick", { kind: "other", vehicle: { ...V, line: "bart:green", destination: "Daly City" } }, lineOf)).toBe("Following the Green line train to Daly City");
    expect(pickSaid("pick", { kind: "other", vehicle: { ...V, system: "muni", line: "muni:n", destination: undefined } }, lineOf)).toBe("Following the N train");
    expect(pickSaid("pick", { kind: "other", vehicle: { ...V, system: "ferry", line: "ferry:oa", destination: "Alameda" } }, lineOf)).toBe("Following the Oakland Alameda Water Shuttle boat to Alameda");
    expect(pickSaid("pick", { kind: "other", vehicle: { ...V, line: "bart:unknown" } }, lineOf)).toBe("Following a BART train");
    // Letting go keeps today's words.
    expect(pickSaid("stop", { kind: "other", vehicle: { ...V, line: "bart:green" } }, lineOf)).toBe("Stopped following this train");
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
    expect(vehicleWords("ferry")).toEqual({ name: "Ferry", title: "Ferry", a: "a ferry", this: "this boat", that: "That boat", off: "Ferries are off, so the boat is no longer followed." });
    expect(vehicleWords("bart")).toEqual({ name: "BART", title: "BART train", a: "a BART train", this: "this train", that: "That train", off: "BART is off, so its train is no longer followed." });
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

// The pane's clock times (the Area's connection rows, a quiet card's next departure) used their own en-GB copy of this
// formatter; they share this one now. Every minute of the two days the clocks change, and of a winter night, gives the
// same 24-hour time either way: midnight is "00:05", never "24:05".
describe("HHMM", () => {
  const enGB = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  it("writes the same 24-hour Pacific time as the en-GB formatter it replaces, across midnight and both DST changes", () => {
    for (const day of ["2026-03-08T00:00:00-08:00", "2026-11-01T00:00:00-07:00", "2026-12-10T00:00:00-08:00"]) {
      const start = Date.parse(day) - 60 * 60_000;
      for (let t = start; t < start + 26 * 60 * 60_000; t += 60_000) expect(HHMM.format(t)).toBe(enGB.format(t));
    }
    expect(HHMM.format(Date.parse("2026-12-10T00:05:00-08:00"))).toBe("00:05");
    expect(HHMM.format(Date.parse("2026-12-10T18:02:00-08:00"))).toBe("18:02");
  });
});
