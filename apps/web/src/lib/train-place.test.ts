import { createSchedule } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import { describe, expect, it } from "vitest";
import { caltrainFrom } from "../baymap/network";
import { trainSaid, whereIs } from "../baymap/words";
import { createCorridor } from "../map/corridor";
import type { MapVehicle } from "../map/model";
import { mapStations } from "../map/server";
import { lineStations, runEnd, stripTrains } from "./line";
import { toldDelay } from "./train-place";

const schedule = createSchedule(caltrainData);
const C = createCorridor(mapStations());
const line = lineStations(C.stations);
const DATE = "2026-10-22"; // the fixture's Thursday, which the timetable covers
const at = (hhmm: string) => Date.parse(`${DATE}T${hhmm}:00-07:00`);
// The day's 6:25 PM Local from San Francisco, and a northbound one, whatever the timetable makes of the rest.
const sb = schedule.trainsOn(DATE).find((t) => t.number === 154)!;
const nb = schedule.trainsOn(DATE).find((t) => t.number === 155)!;
const place = (t: typeof sb, between: [string, string], fraction: number): MapVehicle => {
  const [a, b] = between.map((id) => schedule.station(id)!);
  return { train: t.number, between, fraction, lat: a!.lat + (b!.lat - a!.lat) * fraction, lon: a!.lon + (b!.lon - a!.lon) * fraction, asOf: "", provenance: "live", service: t.service, direction: t.direction, boarding: false };
};
const now = (v: MapVehicle, ms: number, late = 0) => stripTrains(line, [v], new Map(late ? [[v.train, late]] : []), (x) => runEnd(schedule, x, ms, late))[0]!.where;
const map = (v: MapVehicle, ms: number, late = 0) => whereIs(C, { ...v, runEnd: runEnd(schedule, v, ms, late) });

describe("a train at its first station", () => {
  const v = place(sb, ["san-francisco", "22nd-street"], 0.028);
  it("is there, and says when it leaves, on the map and on Now, until its time passes", () => {
    expect(sb.stops[0]).toMatchObject({ stationId: "san-francisco", departs: "18:25" });
    for (const said of [now, map]) {
      expect(said(v, at("18:00"))).toBe("at San Francisco, leaves 6:25 PM by the timetable");
      expect(said(v, at("18:27"), 4)).toBe("at San Francisco, leaves 6:25 PM by the timetable");
      expect(said(v, at("18:26"))).toBe("between San Francisco and 22nd Street");
    }
  });
  it("is never approaching it: the network view's next stop is its origin and its position a little past", () => {
    const net = (t: typeof sb, origin: string, off: number) => {
      const m = C.station(origin)!.measure;
      return caltrainFrom([{ id: String(t.number), system: "caltrain", line: "caltrain", alongM: m + off, asOf: new Date(at("18:00")).toISOString(), source: "reported", next: { station: origin, alongM: m, at: "" }, provenance: "live" }], { schedule }, C)[0]!;
    };
    const south = net(sb, "san-francisco", 75), north = net(nb, nb.stops[0]!.stationId, -75);
    const origin = C.station(nb.stops[0]!.stationId)!.name;
    // As the map calls it today, without the timetable's part.
    expect(whereIs(C, south)).toBe("at San Francisco");
    expect(whereIs(C, north)).toBe(`at ${origin}`);
    expect(trainSaid(C, south, at("18:00"))).toContain("154, at San Francisco, reported");
    expect(map(south, at("18:00"))).toBe("at San Francisco, leaves 6:25 PM by the timetable");
    expect(map(north, at("18:00"))).toMatch(new RegExp(`^at ${origin}, leaves \\d+:\\d\\d PM by the timetable$`));
  });
});

describe("a train at its last station", () => {
  const [before, last] = sb.stops.slice(-2).map((s) => s.stationId) as [string, string];
  const [nbBefore, nbLast] = nb.stops.slice(-2).map((s) => s.stationId) as [string, string];
  it("has arrived, at the platform or reported just short of it", () => {
    for (const said of [now, map]) {
      expect(said(place(sb, [last, last], 0), at("20:10"))).toBe(`arrived at ${C.station(last)!.name}`);
      expect(said(place(nb, [nbBefore, nbLast], 0.97), at("20:10"))).toBe("arrived at San Francisco");
      expect(said(place(sb, [before, last], 0.88), at("20:05"))).toBe(`approaching ${C.station(last)!.name}`);
    }
    expect(whereIs(C, place(nb, [nbBefore, nbLast], 0.97))).toBe("arrived at San Francisco");
  });
});

it("a train mid-run is said the same on the map and on Now", () => {
  for (const f of [0, 0.4, 0.85, 0.9, 1]) {
    const v = place(sb, ["hillsdale", "belmont"], f);
    expect(now(v, at("19:00"))).toBe(map(v, at("19:00")));
  }
});

it("less than a minute early is on time", () => {
  const stop = (s: number) => ({ scheduledAt: "2026-12-27T05:16:00Z", expectedAt: new Date(Date.parse("2026-12-27T05:16:00Z") + s * 1000).toISOString(), delayMinutes: Math.round(s / 60) });
  expect([-36, -59, -60, -150, 0, 36, 240].map((s) => toldDelay(stop(s)))).toEqual([0, 0, -1, -2, 0, 1, 4]);
  expect(toldDelay(undefined)).toBeUndefined();
});
