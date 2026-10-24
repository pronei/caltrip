import { describe, expect, it } from "vitest";
import { caltrain } from "../src/caltrain.ts";
import * as fx from "../src/fixtures/scenario-2026-10-22.ts";

const at = "2026-10-22T17:57-07:00";

describe("departures() against the 2026-10-22 fixture", () => {
  it("returns the Now screen's three rows first, in order, with the fixture provenance", () => {
    const rows = caltrain.departures("san-francisco", "palo-alto", at, { realtime: fx.realtime });
    expect(rows.slice(0, 3).map((d) => d.train)).toEqual([526, 154, 428]);
    expect(rows.slice(0, 3)).toEqual(fx.nowRows);
    expect(rows.slice(0, 3).map((d) => d.provenance)).toEqual(["illustrative", "illustrative", "illustrative"]);
    expect(rows[3]).toMatchObject({ train: 156, provenance: "schedule" });
  });

  it("reproduces the whole San Francisco → Palo Alto board, departed trains included", () => {
    const rows = caltrain.departures("san-francisco", "palo-alto", at, { realtime: fx.realtime, departedWithin: 40 });
    expect(rows.slice(0, fx.sfToPaloAlto.length)).toEqual(fx.sfToPaloAlto);
  });

  it("reproduces the San Jose Diridon northbound board", () => {
    const rows = caltrain.departures("san-jose-diridon", null, at, { direction: "nb", realtime: fx.realtime, limit: 3 });
    expect(rows).toEqual(fx.diridonNorthbound);
  });

  it("is the schedule alone without the real-time layer", () => {
    const rows = caltrain.departures("san-francisco", "palo-alto", at, { limit: 3 });
    expect(rows.map((d) => [d.train, d.departs, d.arrives, d.provenance])).toEqual([
      [526, "18:20", "18:59", "schedule"],
      [154, "18:25", "19:14", "schedule"],
      [428, "18:48", "19:29", "schedule"],
    ]);
    expect(rows.every((d) => d.track === undefined && d.delayMinutes === undefined)).toBe(true);
  });
});

describe("the fixture agrees with the published schedule", () => {
  it("526's stops and the SF → Palo Alto fare", () => {
    expect(caltrain.stopsBetween(526, "san-francisco", "palo-alto")).toEqual(fx.train526Stops);
    expect(caltrain.fare("san-francisco", "palo-alto")).toEqual(fx.savedTrip.fare);
    expect(fx.fareChange.before).toBe(fx.savedTrip.fare.amount);
    // +25¢ per zone after the first.
    expect(fx.fareChange.after).toBe(fx.fareChange.before + 0.25 * (fx.savedTrip.fare.zones - 1));
  });

  it("vehicles are the trains the timetable has on the line, where it has them", () => {
    const scheduled = caltrain.positionsAt(at);
    expect(new Set(fx.vehicles.map((v) => v.train))).toEqual(new Set(scheduled.map((v) => v.train)));
    for (const v of fx.vehicles) {
      const s = scheduled.find((x) => x.train === v.train)!;
      // 153 is shown boarding at Diridon a minute early; the rest sit where the schedule puts them.
      if (v.train === 153) continue;
      expect(v.between, `train ${v.train}`).toEqual(s.between);
      expect(Math.abs(v.lat - s.lat) + Math.abs(v.lon - s.lon)).toBeLessThan(0.001);
    }
  });

  it("every fixture station id exists", () => {
    const ids = new Set(caltrain.stations.map((s) => s.id));
    const used = [
      ...fx.vehicles.flatMap((v) => v.between),
      ...fx.realtime.trips.flatMap((t) => t.stops.map((s) => s.stationId)),
      ...fx.alerts.flatMap((a) => a.affects.stationIds),
      ...fx.train526Stops.map((s) => s.stationId),
      fx.SAVED_TRIP.from,
      fx.SAVED_TRIP.to,
    ];
    for (const id of used) expect(ids.has(id), id).toBe(true);
  });

  it("every object that reaches a screen carries provenance", () => {
    const objects = [
      ...fx.sfToPaloAlto,
      ...fx.diridonNorthbound,
      ...fx.vehicles,
      ...fx.alerts,
      ...fx.diridonConnections,
      fx.savedTrip.departure,
      fx.savedTrip.fare,
      fx.fareChange,
    ];
    for (const o of objects) expect(["schedule", "live", "illustrative"]).toContain(o.provenance);
    // Nothing in the fixture claims to be live.
    expect(objects.some((o) => o.provenance === "live")).toBe(false);
    // Connecting-agency times, vehicles and alerts are illustrative.
    expect([...fx.vehicles, ...fx.alerts, ...fx.diridonConnections].every((o) => o.provenance === "illustrative")).toBe(true);
  });
});
