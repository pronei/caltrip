import { createSchedule } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import * as fx from "@caltrip/data/fixtures";
import { describe, expect, it } from "vitest";
import { lineStations, stripTrains } from "../lib/line";
import { createCorridor } from "./corridor";
import { trainSaid } from "../baymap/words";
import { mapStations } from "./server";
import { boardAt, formatWhen, minutesUntil, timetableSlice, vehiclesAt, withLiveVehicles } from "./timetable";

const slice = timetableSlice(caltrainData, fx.SERVICE_DATE, "17:57");
const schedule = createSchedule(slice);
const at = (hhmm: string) => `${fx.SERVICE_DATE}T${hhmm}:00-07:00`;
const now = vehiclesAt(schedule, fx.realtime, fx.NOW);
const find = (n: number) => now.find((v) => v.train === n)!;

describe("the timetable slice the island fetches", () => {
  it("holds the service day's trains still out at 5:57 PM, and nothing the map does not use", () => {
    const day = createSchedule(caltrainData).trainsOn(fx.SERVICE_DATE);
    expect(slice.trains.map((t) => t.number)).toEqual(day.filter((t) => (t.stops.at(-1)!.arrives ?? t.stops.at(-1)!.departs) >= "17:57").map((t) => t.number));
    expect(slice.trains.map((t) => t.number)).toEqual(expect.arrayContaining([152, 153, 526, 154]));
    expect(slice.trains.every((t) => t.shapeId === undefined)).toBe(true);
    expect(slice.shapes).toEqual({});
    expect(slice.fares).toEqual({});
    expect(JSON.stringify(slice).length).toBeLessThan(60_000);
  });
});

describe("where trains are at 5:57 PM (the fixture scenario)", () => {
  it("places the scenario's eleven trains, from the published timetable", () => {
    expect(now.map((v) => v.train).sort((a, b) => a - b)).toEqual(fx.vehicles.map((v) => v.train).sort((a, b) => a - b));
    expect(find(152)).toMatchObject({ service: "local", direction: "sb", between: ["san-francisco", "22nd-street"], boarding: false, provenance: "schedule" });
    expect(find(150)).toMatchObject({ between: ["hillsdale", "hillsdale"], boarding: true });
  });

  it("puts 153 at San Jose Diridon with its doors open: the fixture's illustrative boarding", () => {
    expect(find(153)).toMatchObject({ direction: "nb", between: ["san-jose-diridon", "san-jose-diridon"], boarding: true, provenance: "illustrative" });
  });

  it("runs 154 four minutes behind its timetable (the fixture's illustrative delay)", () => {
    const late = vehiclesAt(schedule, fx.realtime, at("18:40")).find((v) => v.train === 154)!;
    const timetable = schedule.positionsAt(at("18:36")).find((v) => v.train === 154)!;
    expect(late).toMatchObject({ between: timetable.between, fraction: timetable.fraction, provenance: "illustrative" });
  });

  it("returns no trains, without throwing, when the slice has none", () => {
    expect(vehiclesAt(createSchedule({ ...slice, trains: [] }), fx.realtime, fx.NOW)).toEqual([]);
  });
});

describe("the Station tier's board", () => {
  it("lists San Jose Diridon northbound as the fixture does, with its illustrative tracks", () => {
    const nb = boardAt(schedule, fx.realtime, "san-jose-diridon", fx.NOW).filter((d) => d.direction === "nb");
    expect(nb.slice(0, 3).map((d) => [d.departs, d.train, d.status, d.track ?? null, d.trackChangedFrom ?? null])).toEqual([
      ["17:58", 153, "boarding", "4", "2"],
      ["18:22", 527, "scheduled", "3", null],
      ["18:28", 155, "scheduled", null, null],
    ]);
    expect(nb[0].destination).toBe("San Francisco");
  });

  it("lists San Francisco's next trains: 526 on track 6, then 154 four minutes late", () => {
    const sf = boardAt(schedule, fx.realtime, "san-francisco", fx.NOW);
    expect(sf.slice(0, 2).map((d) => d.train)).toEqual([526, 154]);
    expect(sf[0]).toMatchObject({ departs: "18:20", track: "6", destination: "San Jose Diridon" });
    expect(sf[1]).toMatchObject({ departs: "18:25", delayMinutes: 4 });
    expect(minutesUntil(sf[1], fx.NOW)).toBe(32);
  });
});

it("says when, in the line's time zone", () => {
  expect(formatWhen(fx.NOW)).toBe("Thursday, Oct 22, 5:57 PM");
});

// #122: the live service places a train from 511's stop times when 511's position contradicts them. The position
// below is the service's estimate for 162 from its README; laid over the timetable at the scenario's 5:57 PM it is
// only a shape to carry through, not a claim about that moment.
describe("a position the live service estimated from 511's stop times", () => {
  const est = { train: 162, service: "local" as const, direction: "sb" as const, lat: 37.61518, lon: -122.39923, between: ["san-bruno", "millbrae"] as [string, string], fraction: 0.5, asOf: "2026-11-18T04:43:30Z", provenance: "live" as const, estimated: "stop-times" as const };
  const v162 = withLiveVehicles(now, [est], schedule).find((v) => v.train === 162)!;
  const corridor = createCorridor(mapStations());

  it("is drawn where the service put it, still marked estimated", () => {
    expect(v162).toMatchObject({ between: ["san-bruno", "millbrae"], fraction: 0.5, provenance: "live", estimated: "stop-times", boarding: false });
  });

  it("is hollow on Now's line strip, which says so in words", () => {
    expect(stripTrains(lineStations(corridor.stations), [v162])[0]).toMatchObject({ train: 162, provenance: "live", estimated: true });
    expect(stripTrains(lineStations(corridor.stations), [{ ...v162, estimated: undefined }])[0].estimated).toBeUndefined();
  });

  it("says so in the map's list of trains", () => {
    const asOf = Date.parse(est.asOf);
    expect(trainSaid(corridor, v162, asOf)).toBe("Southbound Local 162, between San Bruno and Millbrae, estimated from 511's stop times");
    expect(trainSaid(corridor, { ...v162, estimated: undefined }, asOf + 30_000)).toBe("Southbound Local 162, between San Bruno and Millbrae, reported 30 seconds ago");
  });
});
