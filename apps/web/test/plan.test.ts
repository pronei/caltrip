// WP10 (#90): Plan's options carry what is true of each train: its stops with times, what it skips, where it runs.
// Worked out from one origin's schedule file (what the island fetches) and checked against the whole-schedule queries
// in @caltrip/data, for San Francisco → Palo Alto on a weekday evening and a Saturday, and for pairs an Express skips.
import { describe, expect, it } from "vitest";
import { originFile, pairSource } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import { optionsFor } from "../src/lib/trips";

const TZ = caltrainData.timezone;
const src = (id: string) => pairSource(originFile(caltrainData, id));
const SF = "san-francisco", PA = "palo-alto", DIRIDON = "san-jose-diridon";
const THURSDAY_EVENING = "2026-11-12T17:57:00-08:00", SATURDAY_NOON = "2026-11-14T12:00:00-08:00", FRIDAY_LATE = "2026-11-13T23:50:00-08:00";
const train = (n: number) => caltrainData.trains.find((t) => t.number === n)!;
const svc = (s: string) => (s === "express" || s === "limited" ? s : "local");

describe("Plan's options for a pair", () => {
  it("San Francisco → Palo Alto on a weekday evening: the next five trains, each with its own stops and run", () => {
    const { options, cadence, fare } = optionsFor(src(SF), { from: SF, to: PA }, THURSDAY_EVENING, TZ, originFile(caltrainData, SF).fares);
    const want = caltrain.nextTrips(SF, PA, THURSDAY_EVENING, { limit: 5 });
    expect(options).toHaveLength(5);
    expect(options.map((o) => [o.train, o.service, o.departs, o.arrives])).toEqual(want.map((t) => [t.train, svc(t.service), t.departs, t.arrives]));
    for (const [i, o] of options.entries()) {
      const t = want[i]!;
      // Every stop after the origin, up to and including Palo Alto, with the time the train is there.
      expect(o.stops.map((s) => s.id)).toEqual(caltrain.stopsBetween(t.train, SF, PA).map((s) => s.stationId));
      expect(o.stops.map((s) => s.time)).toEqual(caltrain.stopsBetween(t.train, SF, PA).map((s) => s.arrives ?? s.departs));
      expect(o.stops.at(-1)).toEqual({ id: PA, time: o.arrives });
      expect([o.origin, o.terminus, o.skipped]).toEqual([train(t.train).stops[0]!.stationId, train(t.train).stops.at(-1)!.stationId, t.skipped]);
      expect(o.departsAt).toBe(t.departsAt);
    }
    // The 526 Express calls at six stations between and skips the seven others that run that day; the Locals skip none.
    expect(options.map((o) => [o.train, o.stops.length - 1, o.skipped])).toEqual([[526, 6, 7], [154, 13, 0], [428, 7, 6], [156, 13, 0], [158, 13, 0]]);
    // The fare is one number for the pair and the Cadence strip counts the trains within the hour.
    expect(fare).toBe(`$${caltrain.fare(SF, PA).amount.toFixed(2)}`);
    expect(cadence).toEqual(want.filter((t) => t.departsAt - Date.parse(THURSDAY_EVENING) <= 3_600_000).map((t) => ({ time: t.departs, service: svc(t.service) })));
  });

  it("puts each option on the moment's clock: `dep` counts minutes from midnight at the moment", () => {
    const { options } = optionsFor(src(SF), { from: SF, to: PA }, THURSDAY_EVENING, TZ);
    // 5:57 PM is minute 1077; the 526 leaves at 6:20 PM, 23 minutes on.
    expect(options.map((o) => o.dep)).toEqual([1100, 1105, 1128, 1135, 1165]);
  });

  it("on a Saturday: the weekend timetable's trains, which stop at Broadway and skip nothing", () => {
    const { options } = optionsFor(src(SF), { from: SF, to: PA }, SATURDAY_NOON, TZ);
    const want = caltrain.nextTrips(SF, PA, SATURDAY_NOON, { limit: 5 });
    expect(options.map((o) => o.train)).toEqual(want.map((t) => t.train));
    expect(options.every((o) => o.service === "local" && o.skipped === 0 && o.stops.length === 15)).toBe(true);
    expect(options[0]!.stops.map((s) => s.id)).toContain("broadway");
    // None of Thursday's trains.
    const thursday = new Set(caltrain.trainsOn("2026-11-12").map((t) => t.number));
    expect(options.some((o) => thursday.has(o.train))).toBe(false);
  });

  it("for a pair an Express skips most of, San Francisco → San Jose Diridon: an Express, a Limited and Locals that differ", () => {
    const { options } = optionsFor(src(SF), { from: SF, to: DIRIDON }, THURSDAY_EVENING, TZ);
    const [express, local, limited] = options;
    expect([express!.service, express!.stops.length - 1, express!.skipped]).toEqual(["express", 9, 12]);
    expect([limited!.service, limited!.stops.length - 1, limited!.skipped]).toEqual(["limited", 14, 7]);
    expect(local!.service).toBe("local");
    // No two of them call at the same stops.
    expect(new Set([express, limited, local].map((o) => o!.stops.map((s) => s.id).join())).size).toBe(3);
  });

  it("northbound, where trains began up the line: the origin is the train's, not the rider's", () => {
    const { options } = optionsFor(src(PA), { from: PA, to: SF }, THURSDAY_EVENING, TZ);
    expect(options.slice(0, 3).map((o) => [o.train, o.origin, o.terminus])).toEqual([[425, DIRIDON, SF], [153, "tamien", SF], [527, DIRIDON, SF]]);
  });

  it("late on a Friday night: the last train's times run past 24:00, and Saturday's timetable follows it", () => {
    const { options } = optionsFor(src(SF), { from: SF, to: PA }, FRIDAY_LATE, TZ);
    expect(options.map((o) => [o.train, o.departs, o.arrives])).toEqual(caltrain.nextTrips(SF, PA, FRIDAY_LATE, { limit: 5 }).map((t) => [t.train, t.departs, t.arrives]));
    expect(options.slice(0, 2).map((o) => [o.train, o.departs, o.arrives])).toEqual([[176, "24:05", "24:54"], [602, "07:55", "08:46"]]);
    expect(options[0]!.stops.at(-1)).toEqual({ id: PA, time: "24:54" });
    // 11:50 PM is minute 1430: the 176 leaves at 12:05 AM, 15 minutes on, so `dep` runs past 1440.
    expect(options[0]!.dep).toBe(1445);
  });

  it("says nothing for a pair with no direct train", () => {
    expect(optionsFor(src(SF), { from: SF, to: "stanford" }, THURSDAY_EVENING, TZ).options).toEqual([]);
  });
});
