import { describe, expect, it } from "vitest";
import { caltrain, caltrainData } from "../src/caltrain.ts";
import { firstDeparture, lastDeparture, nextTrips, shiftDate } from "../src/gtfs/pair.ts";
import { originFile, pairSource } from "../src/gtfs/origin.ts";
import { toLocalIso } from "../src/time.ts";

const SF = "san-francisco", PA = "palo-alto";
const local = (ms: number) => toLocalIso(ms);

describe("lastDeparture", () => {
  it("is tonight's 12:05 AM train at 11:30 PM on a weekday", () => {
    const last = caltrain.lastDeparture(SF, PA, "2026-10-22T23:30:00-07:00")!;
    expect(last).toMatchObject({ train: 176, departs: "24:05", arrives: "24:54", serviceDate: "2026-10-22", provenance: "schedule" });
    expect(local(last.departsAt)).toBe("2026-10-23T00:05:00-07:00");
  });

  it("is still the night before's train just after midnight, until it leaves", () => {
    const at = "2026-10-23T00:01:00-07:00";
    expect(caltrain.lastDeparture(SF, PA, at)).toMatchObject({ train: 176, serviceDate: "2026-10-22" });
    expect(caltrain.nextTrips(SF, PA, at, { limit: 1 })[0]).toMatchObject({ train: 176, serviceDate: "2026-10-22" });
  });

  it("says when the last train left once it has gone", () => {
    const at = "2026-10-23T00:45:00-07:00";
    const last = caltrain.lastDeparture(SF, PA, at)!;
    expect(last).toMatchObject({ train: 176, serviceDate: "2026-10-22" });
    expect(last.departsAt).toBeLessThan(new Date(at).getTime());
  });

  it("uses the weekend timetable on Saturday night", () => {
    expect(caltrain.lastDeparture(SF, PA, "2026-10-24T22:00:00-07:00")).toMatchObject({ train: 668, departs: "24:05", serviceDate: "2026-10-24" });
  });

  it("is undefined where no train runs between the stations", () => {
    expect(caltrain.lastDeparture(SF, "stanford", "2026-10-22T23:30:00-07:00")).toBeUndefined();
  });
});

describe("firstDeparture", () => {
  it("resumes at 4:55 AM after a weekday night, from 11:30 PM and from 12:45 AM", () => {
    for (const at of ["2026-10-22T23:30:00-07:00", "2026-10-23T00:45:00-07:00", "2026-10-23T04:30:00-07:00"]) {
      const first = caltrain.firstDeparture(SF, PA, at)!;
      expect(first).toMatchObject({ train: 102, departs: "04:55", serviceDate: "2026-10-23" });
      expect(local(first.departsAt)).toBe("2026-10-23T04:55:00-07:00");
    }
  });

  it("waits for the later weekend first train on Saturday morning", () => {
    expect(caltrain.firstDeparture(SF, PA, "2026-10-24T01:00:00-07:00")).toMatchObject({ train: 602, departs: "07:55", serviceDate: "2026-10-24" });
  });

  it("runs the weekend timetable on holidays: Thanksgiving and Christmas", () => {
    expect(caltrain.firstDeparture(SF, PA, "2026-11-26T01:00:00-08:00")).toMatchObject({ train: 602, serviceDate: "2026-11-26" });
    expect(caltrain.firstDeparture(SF, PA, "2026-12-25T01:00:00-08:00")).toMatchObject({ train: 602, serviceDate: "2026-12-25" });
  });

  it("runs the modified weekday timetable the day after Thanksgiving: locals only", () => {
    const trips = caltrain.nextTrips(SF, PA, "2026-11-27T04:00:00-08:00", { limit: 40 }).filter((t) => t.serviceDate === "2026-11-27");
    expect(trips[0]).toMatchObject({ train: 102 });
    expect(trips.every((t) => t.service === "local")).toBe(true);
  });

  it("keeps wall-clock times right across the end of daylight saving time (Nov 1, 2026)", () => {
    // Saturday night's last train leaves at 12:05 AM PDT, before clocks go back at 2:00.
    const last = caltrain.lastDeparture(SF, PA, "2026-10-31T23:30:00-07:00")!;
    expect(last).toMatchObject({ train: 668, serviceDate: "2026-10-31" });
    expect(local(last.departsAt)).toBe("2026-11-01T00:05:00-07:00");
    // Sunday's first train is at 7:55 AM PST, not 6:55 or 8:55.
    const first = caltrain.firstDeparture(SF, PA, "2026-11-01T01:30:00-08:00")!;
    expect(first).toMatchObject({ train: 602, serviceDate: "2026-11-01" });
    expect(local(first.departsAt)).toBe("2026-11-01T07:55:00-08:00");
  });
});

describe("origin files", () => {
  const sf = originFile(caltrainData, SF);

  it("hold one station's trains by service day, with onward stops, fares and the feed version", () => {
    expect(sf.feed.version).toBe(caltrainData.feed.version);
    expect(Object.keys(sf.services).sort()).toEqual(expect.arrayContaining(["72981", "72982"]));
    const all = Object.values(sf.services).flatMap((s) => s.trains);
    expect(all.every((t) => t.stops[0]!.stationId === SF)).toBe(true);
    expect(all.every((t) => t.direction === "sb")).toBe(true); // San Francisco is the end of the line northbound
    expect(sf.fares[PA]).toBe(caltrain.fare(SF, PA).amount);
    expect(sf.fares[SF]).toBeUndefined();
  });

  it("answer the same questions as the whole schedule", () => {
    const src = pairSource(sf);
    for (const at of ["2026-10-22T17:57:00-07:00", "2026-10-22T23:30:00-07:00", "2026-10-23T00:45:00-07:00", "2026-10-24T09:00:00-07:00", "2026-11-26T12:00:00-08:00"]) {
      for (const to of [PA, "san-jose-diridon", "gilroy", "bayshore"]) {
        expect(nextTrips(src, SF, to, at, { limit: 6 })).toEqual(caltrain.nextTrips(SF, to, at, { limit: 6 }));
        expect(lastDeparture(src, SF, to, at)).toEqual(caltrain.lastDeparture(SF, to, at));
        expect(firstDeparture(src, SF, to, at)).toEqual(caltrain.firstDeparture(SF, to, at));
      }
    }
  });

  it("cover every station, both directions in the middle of the line", () => {
    for (const s of caltrainData.stations) {
      const f = originFile(caltrainData, s.id);
      const dirs = new Set(Object.values(f.services).flatMap((x) => x.trains.map((t) => t.direction)));
      if (s.id === SF) expect([...dirs]).toEqual(["sb"]);
      else if (s.id === "gilroy") expect([...dirs]).toEqual(["nb"]);
      else if (s.id !== "stanford") expect(dirs.size).toBe(2);
    }
  });
});

// WP10 (#90): what a trip says about its own train, so Plan can open a row to what is true of that train.
describe("where a trip's train runs and what it skips", () => {
  const THU = "2026-10-22T17:57:00-07:00", SAT = "2026-10-24T12:00:00-07:00";
  const line = caltrainData.stations.map((s) => s.id);
  const train = (n: number) => caltrainData.trains.find((t) => t.number === n)!;
  /**
   * An independent count: the stations strictly between the two on the line that some train runs through that day
   * (Stanford has no trains, Broadway has none on weekdays), minus the ones this train calls at.
   */
  const skippedBy = (from: string, to: string, date: string, calls: string[]) => {
    const served = new Set(caltrain.trainsOn(date).flatMap((t) => t.stops.map((s) => s.stationId)));
    const [i, j] = [line.indexOf(from), line.indexOf(to)];
    const between = (i < j ? line.slice(i + 1, j) : line.slice(j + 1, i)).filter((id) => served.has(id));
    return between.filter((id) => !calls.includes(id)).length;
  };

  it("San Francisco → Palo Alto on a weekday evening: the Express skips seven stations, the Locals none", () => {
    const trips = caltrain.nextTrips(SF, PA, THU, { limit: 6 });
    expect(trips.map((t) => [t.train, t.service, t.skipped])).toEqual([[526, "express", 7], [154, "local", 0], [428, "limited", 6], [156, "local", 0], [158, "local", 0], [160, "local", 0]]);
    for (const t of trips) {
      expect(t.origin, `${t.train} starts at San Francisco`).toBe(SF);
      expect(t.terminus).toBe(train(t.train).stops.at(-1)!.stationId);
      expect(t.skipped).toBe(skippedBy(SF, PA, t.serviceDate, t.stops.slice(0, -1).map((s) => s.stationId)));
    }
    // Two Locals run on to Tamien, the rest end at San Jose Diridon.
    expect(trips.map((t) => t.terminus)).toEqual(["san-jose-diridon", "san-jose-diridon", "san-jose-diridon", "tamien", "san-jose-diridon", "tamien"]);
  });

  it("counts Broadway on a Saturday, when it is served, and not on a weekday, when it is not", () => {
    const sat = caltrain.nextTrips(SF, PA, SAT, { limit: 6 });
    expect(sat.every((t) => t.service === "weekend" && t.skipped === 0)).toBe(true);
    expect(sat[0]!.stops.map((s) => s.stationId)).toContain("broadway");
    expect(caltrain.nextTrips(SF, PA, THU, { limit: 2 }).flatMap((t) => t.stops.map((s) => s.stationId))).not.toContain("broadway");
  });

  it("for a pair an Express skips most of: San Francisco → San Jose Diridon, and Hillsdale → Mountain View", () => {
    // 21 stations between are served that day; the Express calls at 9 of them, the Limited at 14, the Locals at 20 (all but
    // College Park, which four trains a day serve).
    const trips = caltrain.nextTrips(SF, "san-jose-diridon", THU, { limit: 6 });
    expect(trips.map((t) => [t.train, t.skipped])).toEqual([[526, 12], [154, 1], [428, 7], [156, 1], [158, 1], [160, 1]]);
    for (const t of trips) expect(t.skipped).toBe(skippedBy(SF, "san-jose-diridon", t.serviceDate, t.stops.slice(0, -1).map((s) => s.stationId)));
    const hm = caltrain.nextTrips("hillsdale", "mountain-view", THU, { limit: 6 });
    expect(hm.map((t) => [t.train, t.skipped])).toEqual([[150, 0], [424, 2], [152, 0], [526, 5], [154, 0], [428, 2]]);
    const ids = train(526).stops.map((s) => s.stationId);
    expect(hm.find((t) => t.train === 526)!.stops.map((s) => s.stationId)).toEqual(ids.slice(ids.indexOf("hillsdale") + 1, ids.indexOf("mountain-view") + 1));
  });

  it("names the station a train started from, which is not the rider's when it began up the line", () => {
    const north = caltrain.nextTrips(PA, SF, THU, { limit: 6 });
    // The 425 and 527 began at San Jose Diridon, the 153 at Tamien: the rider boards partway along.
    expect(north.map((t) => [t.train, t.origin, t.terminus])).toEqual([
      [425, "san-jose-diridon", SF], [153, "tamien", SF], [527, "san-jose-diridon", SF], [155, "san-jose-diridon", SF], [429, "san-jose-diridon", SF], [157, "tamien", SF],
    ]);
    for (const t of north) expect(t.origin).toBe(train(t.train).stops[0]!.stationId);
  });

  it("is the same from an origin file, which holds only the stops from its own station on", () => {
    for (const [from, to] of [[SF, PA], [PA, SF], ["hillsdale", "mountain-view"], ["san-jose-diridon", SF]] as const) {
      const file = originFile(caltrainData, from);
      for (const t of Object.values(file.services).flatMap((s) => s.trains)) expect(t.origin, `${t.number} at ${from}`).toBe(train(t.number).stops[0]!.stationId);
      for (const at of [THU, SAT, "2026-10-22T07:40:00-07:00"]) {
        expect(nextTrips(pairSource(file), from, to, at, { limit: 8 })).toEqual(caltrain.nextTrips(from, to, at, { limit: 8 }));
      }
    }
  });
});

describe("shiftDate", () => {
  it("crosses month and year ends", () => {
    expect(shiftDate("2026-10-31", 1)).toBe("2026-11-01");
    expect(shiftDate("2027-01-01", -1)).toBe("2026-12-31");
  });
});
