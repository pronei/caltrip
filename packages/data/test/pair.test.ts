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

describe("shiftDate", () => {
  it("crosses month and year ends", () => {
    expect(shiftDate("2026-10-31", 1)).toBe("2026-11-01");
    expect(shiftDate("2027-01-01", -1)).toBe("2026-12-31");
  });
});
