// WP4 milestone 4a: without the scenario, "now" is the rider's clock in America/Los_Angeles and the service day comes
// from the GTFS calendars. The islands' board and hero queries run over the per-station schedule files; here they
// are checked against the whole-schedule queries in @caltrip/data at three moments: a weekday evening, a weekday
// morning, and a Saturday (plus the small hours, when the night before is still running).
import { describe, expect, it } from "vitest";
import { originFile, pairSource } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import type { StationView } from "@caltrip/data/live/browser";
import { boardAt, liveBoard } from "../src/lib/board";
import { heroAt, withLive } from "../src/lib/hero";
import { SCENARIO } from "../src/lib/mode";

const src = (id: string) => pairSource(originFile(caltrainData, id));
const name = (id: string) => caltrain.station(id)?.name ?? id;
const rides = caltrainData.trains.map((t) => t.number);
const pair = { from: "san-francisco", to: "palo-alto" };

const MOMENTS = {
  thursdayEvening: "2026-11-12T17:57:00-08:00",
  thursdayMorning: "2026-11-12T07:40:00-08:00",
  saturdayNoon: "2026-11-14T12:00:00-08:00",
  saturdaySmallHours: "2026-11-14T00:01:00-08:00",
};

describe.skipIf(SCENARIO)("the real clock (no scenario)", () => {
  it("is the default: PUBLIC_SCENARIO is off unless set", () => {
    expect(SCENARIO).toBe(false);
  });

  describe("Station board at San Jose Diridon", () => {
    const board = (at: string) => boardAt(src("san-jose-diridon"), "san-jose-diridon", Date.parse(at), 0, 90);

    it("shows different, correct departures at two times and on a Saturday", () => {
      const evening = board(MOMENTS.thursdayEvening), morning = board(MOMENTS.thursdayMorning), saturday = board(MOMENTS.saturdayNoon);
      for (const [at, rows] of [[MOMENTS.thursdayEvening, evening], [MOMENTS.thursdayMorning, morning], [MOMENTS.saturdayNoon, saturday]] as const) {
        expect(rows.length, at).toBeGreaterThan(0);
        // Every row leaves within the window, on a service day whose calendar runs.
        for (const r of rows) {
          expect(r.departsAt).toBeGreaterThanOrEqual(Date.parse(at));
          expect(r.departsAt).toBeLessThanOrEqual(Date.parse(at) + 90 * 60_000);
          expect(caltrain.trainsOn(r.serviceDate).some((t) => t.number === r.train)).toBe(true);
        }
        // The whole schedule's own query agrees, train for train, in each direction.
        for (const direction of ["nb", "sb"] as const) {
          const mine = rows.filter((r) => r.direction === direction);
          const want = caltrain.departures("san-jose-diridon", null, at, { direction, limit: mine.length + 1 });
          expect(mine.map((r) => [r.train, r.departs]), `${at} ${direction}`).toEqual(want.slice(0, mine.length).map((d) => [d.train, d.departs]));
          // ...and the next one it has is past the 90-minute window.
          if (want[mine.length]) expect(want[mine.length]!.train).not.toBe(mine.at(-1)?.train);
        }
      }
      const trains = (rows: typeof evening) => rows.map((r) => r.train).join(",");
      expect(trains(evening)).not.toBe(trains(morning));
      expect(trains(evening)).not.toBe(trains(saturday));
      // Saturday runs the weekend timetable: none of its trains run on the Thursday.
      const thursday = new Set(caltrain.trainsOn("2026-11-12").map((t) => t.number));
      expect(saturday.every((r) => !thursday.has(r.train))).toBe(true);
      expect(saturday.every((r) => r.serviceDate === "2026-11-14")).toBe(true);
    });

    it("keeps Friday night's trains on the board after midnight", () => {
      // 12:01 AM on Saturday: Friday's last train (24:05 on Friday's service day) hasn't left yet.
      const rows = boardAt(src("san-francisco"), "san-francisco", Date.parse(MOMENTS.saturdaySmallHours), 0, 90);
      expect(rows.map((r) => [r.train, r.serviceDate, r.departs])).toEqual([[176, "2026-11-13", "24:05"]]);
    });

    it("lays the live service's values over the schedule, matched to the run", () => {
      const at = Date.parse(MOMENTS.thursdayEvening);
      const rows = boardAt(src("san-jose-diridon"), "san-jose-diridon", at, 10, 90, 60);
      const [a, b] = rows.filter((r) => r.departsAt >= at);
      const iso = (ms: number) => new Date(ms).toISOString();
      const view = {
        asOf: iso(at - 30_000), stale: false, source: "511", station: "san-jose-diridon", alerts: [],
        departures: [
          { train: a!.train, service: a!.service, direction: a!.direction, departs: a!.departs, scheduledAt: iso(a!.departsAt), expectedAt: iso(a!.departsAt + 4 * 60_000), delayMinutes: 4, status: "scheduled", provenance: "live" },
          // Same train number, a day later: not this run.
          { train: b!.train, service: b!.service, direction: b!.direction, departs: b!.departs, scheduledAt: iso(b!.departsAt + 86_400_000), delayMinutes: 9, status: "scheduled", provenance: "live" },
        ],
      } as StationView;
      const out = liveBoard(rows, view, at);
      expect(out.find((r) => r.train === a!.train)).toMatchObject({ delayMinutes: 4, provenance: "live", expectedAt: a!.departsAt + 4 * 60_000 });
      expect(out.find((r) => r.train === b!.train)).toMatchObject({ provenance: "schedule" });
      expect(out.find((r) => r.train === b!.train)!.delayMinutes).toBeUndefined();
      // Rows that have left by the clock say so; without live data the board is the schedule's.
      expect(liveBoard(rows, null, at).filter((r) => r.departsAt < at).every((r) => r.status === "departed" && r.provenance === "schedule")).toBe(true);
    });
  });

  describe("Now hero, San Francisco to Palo Alto", () => {
    const hero = (at: string) => heroAt(src(pair.from), {}, pair, new Date(at), name, rides)!;

    it("shows different, correct next trains at two times and on a Saturday", () => {
      const got = Object.fromEntries(Object.entries(MOMENTS).slice(0, 3).map(([k, at]) => [k, hero(at)]));
      for (const [k, at] of Object.entries(MOMENTS).slice(0, 3)) {
        const want = caltrain.nextTrips(pair.from, pair.to, at, { limit: 3 });
        expect(got[k]!.trip.train, k).toBe(want[0]!.train);
        expect(got[k]!.trip.departs, k).toBe(want[0]!.departs);
        expect(got[k]!.departsAt, k).toBe(want[0]!.departsAt);
        expect(got[k]!.trip.alsoLeaving!.map((r) => r.train), k).toEqual(want.slice(1).map((d) => d.train));
      }
      expect(new Set(Object.values(got).map((h) => h.trip.train)).size).toBe(3);
      const thursday = new Set(caltrain.trainsOn("2026-11-12").map((t) => t.number));
      expect(thursday.has(Number(got.saturdayNoon!.trip.train))).toBe(false);
    });

    it("takes 511's delay for the hero's own run, and says so", () => {
      const at = MOMENTS.thursdayEvening;
      const h = hero(at);
      const view = {
        asOf: at, stale: false, source: "511", station: pair.from, alerts: [],
        departures: [{ train: Number(h.trip.train), service: "express", direction: "sb", departs: h.trip.departs, scheduledAt: new Date(h.departsAt).toISOString(), delayMinutes: 3, status: "scheduled", provenance: "live" }],
      } as StationView;
      expect(withLive(h, view, new Date(at)).trip).toMatchObject({ delayMinutes: 3, source: "live" });
      expect(withLive(h, null, new Date(at)).trip).toMatchObject({ delayMinutes: undefined, source: "schedule" });
    });
  });
});
