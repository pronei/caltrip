import { describe, expect, it } from "vitest";
import { caltrain } from "../src/caltrain.ts";

describe("calendars", () => {
  it("runs the weekday timetable on a Thursday and the weekend one on Saturday", () => {
    expect(caltrain.trainsOn("2026-10-22").some((t) => t.number === 526)).toBe(true);
    expect(caltrain.trainsOn("2026-10-24").every((t) => t.service === "weekend")).toBe(true);
  });

  it("swaps in the weekend timetable on Thanksgiving and the modified one on the day after", () => {
    const thanksgiving = caltrain.trainsOn("2026-11-26");
    expect(thanksgiving.length).toBeGreaterThan(0);
    expect(thanksgiving.every((t) => t.service === "weekend")).toBe(true);
    const friday = caltrain.trainsOn("2026-11-27");
    expect(friday.some((t) => t.number === 526)).toBe(false);
    expect(friday.some((t) => t.tripId.startsWith("M"))).toBe(true);
  });
});

describe("departures", () => {
  it("keeps the previous service day's after-midnight trains", () => {
    const rows = caltrain.departures("san-francisco", null, "2026-10-23T00:01:00-07:00", { limit: 1 });
    expect(rows[0]).toMatchObject({ train: 176, departs: "24:05", status: "scheduled", provenance: "schedule" });
  });

  it("filters by direction and destination", () => {
    const at = "2026-10-22T08:00:00-07:00";
    const nb = caltrain.departures("palo-alto", null, at, { direction: "nb", limit: 5 });
    expect(nb.length).toBe(5);
    expect(nb.every((d) => caltrain.train(d.train, "2026-10-22")!.direction === "nb")).toBe(true);
    const toSj = caltrain.departures("palo-alto", "san-jose-diridon", at, { limit: 5 });
    expect(toSj.every((d) => caltrain.train(d.train, "2026-10-22")!.direction === "sb" && d.arrives! > d.departs)).toBe(true);
  });

  it("never offers a train that does not stop at the destination", () => {
    // Express trains skip Bayshore.
    const rows = caltrain.departures("san-francisco", "bayshore", "2026-10-22T17:57:00-07:00");
    expect(rows.some((d) => d.service === "express")).toBe(false);
  });

  it("throws on unknown stations", () => {
    expect(() => caltrain.departures("nowhere", null, "2026-10-22T17:57:00-07:00")).toThrow(/Unknown station/);
  });
});

describe("stations", () => {
  it("lists the 31 stations north to south with fare zones", () => {
    expect(caltrain.stations).toHaveLength(31);
    expect(caltrain.stations[0]).toMatchObject({ id: "san-francisco", short: "SF", zone: 1, express: true, provenance: "schedule" });
    expect(caltrain.stations.at(-1)).toMatchObject({ id: "gilroy", zone: 6 });
    expect(new Set(caltrain.stations.map((s) => s.zone))).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(caltrain.station("palo-alto")).toMatchObject({ zone: 3, express: true });
    expect(caltrain.station("bayshore")!.express).toBe(false);
  });
});

describe("fares", () => {
  it("prices by zones crossed, both ways", () => {
    expect(caltrain.fare("san-francisco", "san-francisco").amount).toBe(4);
    expect(caltrain.fare("palo-alto", "san-francisco")).toMatchObject({ amount: 8.5, zones: 3 });
    expect(caltrain.fare("san-francisco", "gilroy")).toMatchObject({ amount: 15.25, zones: 6 });
  });
});

describe("positionsAt", () => {
  it("puts a train at the station during its scheduled minute and between stops otherwise", () => {
    const v = caltrain.positionsAt("2026-10-22T17:57:00-07:00");
    expect(v.find((x) => x.train === 150)).toMatchObject({ between: ["hillsdale", "hillsdale"], fraction: 0, provenance: "schedule" });
    const t152 = v.find((x) => x.train === 152)!;
    expect(t152.between).toEqual(["san-francisco", "22nd-street"]);
    expect(t152.fraction).toBeCloseTo(0.4, 3);
    // On the line between the two stations.
    expect(t152.lat).toBeLessThan(caltrain.station("san-francisco")!.lat);
    expect(t152.lat).toBeGreaterThan(caltrain.station("22nd-street")!.lat);
  });
});
