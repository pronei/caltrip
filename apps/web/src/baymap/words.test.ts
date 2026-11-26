import { describe, expect, it } from "vitest";
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { howKnownNet, otherTrainSaid, systemNote } from "./words";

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
const names: Record<string, string> = { "bart:millbrae": "Millbrae" };
const nameOf = (id: string) => names[id];

describe("a system's row in words", () => {
  it("says how many trains and where their places come from", () => {
    expect(systemNote(row({}))).toBe("38 trains · estimated from BART's stop times");
    expect(systemNote(row({ system: "vta", feed: "511", positions: "reported", vehicles: 12 }))).toBe("12 trains · positions from 511");
    expect(systemNote(row({ system: "rail", feed: "511", positions: "reported", vehicles: 1 }))).toBe("1 train · positions from 511");
  });
  it("a silent system says so", () => {
    expect(systemNote(row({ system: "ferry", feed: "511", positions: "none", vehicles: 0, asOf: null, note: "No live data right now" }))).toBe("No live data right now");
    expect(systemNote(row({ vehicles: 0 }))).toBe("No live data right now");
    expect(systemNote(row({ stale: true, vehicles: 0 }))).toBe("No live data right now");
  });
  it("a late feed's trains are still counted, and said to be late", () => {
    expect(systemNote(row({ stale: true }))).toBe("38 trains · estimated from BART's stop times · not current");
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
    expect(howKnownNet(V, "bart", NOW)).toBe("estimated from BART's stop times");
    expect(howKnownNet(V, "511", NOW)).toBe("estimated from 511's stop times");
    expect(howKnownNet({ ...V, source: "timetable" }, "511", NOW)).toBe("from the timetable");
    expect(howKnownNet({ ...V, provenance: "illustrative" }, "bart", NOW)).toBe("estimated from BART's stop times, replayed (illustrative)");
  });
  it("a time from the timetable says so", () => {
    expect(otherTrainSaid({ ...V, source: "timetable" }, nameOf, "511", NOW)).toBe("BART to Antioch · next stop Millbrae, scheduled 6:41 PM · from the timetable");
  });
  it("one line: system, destination, next stop and time, source", () => {
    expect(otherTrainSaid(V, nameOf, "bart", NOW)).toBe("BART to Antioch · next stop Millbrae, expected 6:41 PM · estimated from BART's stop times");
  });
  it("leaves out what the feed doesn't give", () => {
    expect(otherTrainSaid({ ...V, destination: undefined }, nameOf, "bart", NOW)).toBe("BART · next stop Millbrae, expected 6:41 PM · estimated from BART's stop times");
    expect(otherTrainSaid({ ...V, next: undefined }, nameOf, "bart", NOW)).toBe("BART to Antioch · estimated from BART's stop times");
    expect(otherTrainSaid({ ...V, next: { ...V.next!, station: "bart:nowhere" } }, nameOf, "bart", NOW)).toBe("BART to Antioch · estimated from BART's stop times");
    expect(otherTrainSaid({ ...V, system: "vta", standing: "bart:millbrae", source: "reported" }, nameOf, "511", NOW)).toBe("VTA light rail to Antioch · at Millbrae · reported 40 seconds ago");
  });
});
