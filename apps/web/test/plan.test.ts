// WP10 (#90): Plan's options carry what is true of each train: its stops with times, what it skips, where it runs.
// Worked out from one origin's schedule file (what the island fetches) and checked against the whole-schedule queries
// in @caltrip/data, for San Francisco → Palo Alto on a weekday evening and a Saturday, and for pairs an Express skips.
import { describe, expect, it, vi } from "vitest";
import { originFile, pairSource } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import { optionsFor, planFor } from "../src/lib/trips";
import { LATE_SLACK } from "../src/lib/board";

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
    expect(cadence).toEqual(want.filter((t) => t.departsAt - Date.parse(THURSDAY_EVENING) <= 3_600_000).map((t) => ({ time: t.departs, service: svc(t.service), train: t.train, departsAt: t.departsAt })));
  });

  it("puts each option on the moment's clock: `dep` counts minutes from midnight at the moment", () => {
    const { options } = optionsFor(src(SF), { from: SF, to: PA }, THURSDAY_EVENING, TZ);
    // 5:57 PM is minute 1077; the 526 leaves at 6:20 PM, 23 minutes on.
    expect(options.map((o) => o.dep)).toEqual([1100, 1105, 1128, 1135, 1165]);
  });

  it("shows the schedule's own minute at any second of the moment: 12:55 stays 12:55 at 12:35:37", () => {
    // `dep` counts from the start of the moment's minute, so seconds never pull a time back a minute.
    for (const seconds of ["00", "10", "29", "30", "37", "59"]) {
      const { options } = optionsFor(src(SF), { from: SF, to: PA }, `2026-11-12T17:57:${seconds}-08:00`, TZ);
      expect(options.map((o) => o.dep), `at 17:57:${seconds}`).toEqual([1100, 1105, 1128, 1135, 1165]);
      expect(options.map((o) => o.dep % 1440), `at 17:57:${seconds}`).toEqual(options.map((o) => Number(o.departs.slice(0, 2)) * 60 + Number(o.departs.slice(3))));
    }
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

// "How it compares": one line where it is true. First to arrive, or a train that leaves later than the one before it
// and still gets there earlier. A cancelled or departed train is not one you can catch, so it is never compared.
import { compare, type Contender } from "../src/lib/compare";

const at = (hhmm: string) => Date.parse(`2026-11-12T${hhmm}:00-08:00`);
const c = (train: number, leaves: string, arrives: string, more: Partial<Contender> = {}): Contender => ({ train, leavesAt: at(leaves), arrivesAt: at(arrives), ...more });

describe("how a row compares with the others", () => {
  it("says First to arrive on the train that gets there first, and nothing on the others that are no better", () => {
    const rows = [c(526, "18:20", "18:59"), c(154, "18:25", "19:14"), c(428, "18:48", "19:29")];
    expect(rows.map((_, i) => compare(rows, i))).toEqual(["First to arrive", null, null]);
  });

  it("says when a later train overtakes the one before it: leaves later, arrives earlier", () => {
    const rows = [c(513, "18:14", "19:10"), c(526, "18:20", "18:59"), c(154, "18:25", "19:14")];
    expect(compare(rows, 0)).toBeNull();
    expect(compare(rows, 1)).toBe("First to arrive · leaves 6 min later than the 513, arrives 11 min earlier");
    expect(compare(rows, 2)).toBeNull();
  });

  it("a train that overtakes but is not first to arrive says just that", () => {
    const rows = [c(150, "18:00", "19:30"), c(152, "18:10", "19:20"), c(526, "18:15", "18:50")];
    expect(compare(rows, 1)).toBe("Leaves 10 min later than the 150, arrives 10 min earlier");
    expect(compare(rows, 2)).toBe("First to arrive · leaves 5 min later than the 152, arrives 30 min earlier");
  });

  it("skips a cancelled or departed train: it is not First to arrive, and it is not what the next one is compared with", () => {
    const rows = [c(526, "18:20", "18:59", { out: true }), c(154, "18:25", "19:14"), c(428, "18:48", "19:29")];
    expect(rows.map((_, i) => compare(rows, i))).toEqual([null, "First to arrive", null]);
    // 154 is no longer behind a faster train: 428 is compared with it, not with the cancelled 526.
    const faster = [c(526, "18:20", "18:59", { out: true }), c(154, "18:25", "19:40"), c(428, "18:48", "19:29")];
    expect(compare(faster, 2)).toBe("First to arrive · leaves 23 min later than the 154, arrives 11 min earlier");
  });

  it("counts a delay where there is one, and says so whenever a delay from 511 decided the line (#146)", () => {
    // The 526 is 12 minutes late, so the on-time 154 behind it gets in first. It leaves earlier than the late 526 now, so it
    // is not "overtaking" anything: it is simply first, and only because of the 526's delay.
    const rows = [c(526, "18:32", "19:11", { delay: 12 }), c(154, "18:25", "19:00"), c(428, "18:48", "19:29")];
    expect(rows.map((_, i) => compare(rows, i))).toEqual([null, "First to arrive (with delays from 511)", null]);
    // A late train that still gets in ahead of the one before it names that train, and says it counted 511's delay.
    const ahead = [c(513, "18:14", "19:30"), c(526, "18:32", "19:11", { delay: 12 })];
    expect(compare(ahead, 1)).toBe("First to arrive · leaves 18 min later than the 513, arrives 19 min earlier (with delays from 511)");
    // The train it is compared with is the late one: that counts too.
    const behind = [c(526, "18:32", "19:11", { delay: 12 }), c(154, "18:40", "19:05")];
    expect(compare(behind, 1)).toBe("First to arrive · leaves 8 min later than the 526, arrives 6 min earlier (with delays from 511)");
  });

  it("says nothing of 511 when a delay elsewhere didn't change the line", () => {
    // The 428 is 5 minutes late and still last: the 526 is first with or without it.
    const rows = [c(526, "18:20", "18:59"), c(154, "18:25", "19:14"), c(428, "18:53", "19:34", { delay: 5 })];
    expect(compare(rows, 0)).toBe("First to arrive");
    // A train that overtook the one before it on the timetable, and no longer does because that one's delay moved it,
    // says only what is left (first to arrive), and that was so on the timetable too.
    const moved = [c(150, "18:12", "19:30", { delay: 12 }), c(152, "18:10", "19:00")];
    expect(compare(moved, 1)).toBe("First to arrive");
  });

  it("leaving together is not overtaking, and a lone train is simply first", () => {
    const rows = [c(150, "18:00", "19:30"), c(152, "18:00", "19:00")];
    expect(compare(rows, 1)).toBe("First to arrive");
    expect(compare([c(150, "18:00", "19:30")], 0)).toBe("First to arrive");
  });
});

// WP10 milestone 3: 511's values over the schedule. Matched to the run by train and scheduled instant; a late train
// stays until it leaves; a cancelled one stays in the list; nothing is re-sorted.
import type { StationView } from "@caltrip/data/live/browser";
import { alertsFor, cadenceNote, goneWhy, overlay } from "../src/lib/plan";

const iso = (ms: number) => new Date(ms).toISOString();
const pool = (at: string, from = SF, to = PA) => optionsFor(src(from), { from, to }, at, TZ, {}, LATE_SLACK);
const viewOf = (o: ReturnType<typeof pool>["options"], live: Record<number, object>, alerts: object[] = []) => ({
  asOf: iso(Date.parse(THURSDAY_EVENING)), stale: false, source: "511", station: SF, alerts,
  departures: o.filter((x) => live[x.train]).map((x) => ({ train: x.train, service: x.service, direction: "sb", departs: x.departs, scheduledAt: iso(x.departsAt), status: "scheduled", provenance: "live", ...live[x.train] })),
}) as unknown as StationView;

describe("511's values over Plan's rows", () => {
  const now = Date.parse(THURSDAY_EVENING);
  // The pool reaches back for late trains, so it starts before the next one: find trains by number.
  const of = (options: ReturnType<typeof pool>["options"], n: number) => options.find((o) => o.train === n)!;
  const trains = (rows: ReturnType<typeof overlay>) => rows.map((r) => r.o.train);

  it("with no live view the rows are the schedule's next five, untouched", () => {
    const rows = overlay(pool(THURSDAY_EVENING).options, null, now);
    expect(rows.map((r) => [r.o.train, r.status, r.delay, r.live])).toEqual([[526, "scheduled", undefined, false], [154, "scheduled", undefined, false], [428, "scheduled", undefined, false], [156, "scheduled", undefined, false], [158, "scheduled", undefined, false]]);
  });

  it("lays a delay and a cancellation on the run they belong to, and re-sorts nothing", () => {
    const { options } = pool(THURSDAY_EVENING);
    const view = viewOf(options, {
      526: { delayMinutes: 4, expectedAt: iso(of(options, 526).departsAt + 4 * 60_000) },
      154: { status: "cancelled" },
      428: { delayMinutes: 0, expectedAt: iso(of(options, 428).departsAt) },
    });
    const rows = overlay(options, view, now);
    expect(rows.map((r) => [r.o.train, r.status, r.delay, r.live])).toEqual([[526, "scheduled", 4, true], [154, "cancelled", undefined, true], [428, "scheduled", 0, true], [156, "scheduled", undefined, false], [158, "scheduled", undefined, false]]);
  });

  it("does not match a run of the same train on another day, or a departure the schedule is all there is to", () => {
    const { options } = pool(THURSDAY_EVENING);
    const view = viewOf(options, { 526: { delayMinutes: 9, scheduledAt: iso(of(options, 526).departsAt + 86_400_000) }, 154: { provenance: "schedule", delayMinutes: 7 } });
    expect(overlay(options, view, now).every((r) => !r.live && r.delay === undefined)).toBe(true);
  });

  it("keeps a late train in the list after its scheduled time, until it leaves", () => {
    // 6:22 PM: the 6:20 PM 526 is 4 minutes late, so it is still at the platform until 6:24.
    const at = "2026-11-12T18:22:00-08:00";
    const { options } = pool(at);
    const four = { delayMinutes: 4, expectedAt: iso(of(options, 526).departsAt + 4 * 60_000) };
    expect(trains(overlay(options, viewOf(options, { 526: four }), Date.parse(at)))).toEqual([526, 154, 428, 156, 158]);
    expect(overlay(options, viewOf(options, { 526: four }), Date.parse(at))[0]).toMatchObject({ status: "scheduled", delay: 4 });
    // At 6:25 it has gone (its expected time passed). One 511 says departed is not kept either.
    const later = "2026-11-12T18:25:00-08:00", laterPool = pool(later).options;
    expect(trains(overlay(laterPool, viewOf(laterPool, { 526: four }), Date.parse(later)))).toEqual([154, 428, 156, 158, 160]);
    expect(trains(overlay(options, viewOf(options, { 526: { ...four, status: "departed" } }), Date.parse(at)))).toEqual([154, 428, 156, 158, 160]);
  });

  it("keeps a train that is more than 30 minutes late while 511 still expects it, as the station board does (#143)", async () => {
    // The page's own path: planFor over the origin's file (here the committed schedule's), with its own look-back.
    vi.stubGlobal("fetch", async (url: string) => ({ ok: true, json: async () => originFile(caltrainData, /\/schedule\/(.+)\.json$/.exec(url)![1]!) }));
    try {
      // 6:51 PM: the 6:20 PM 526 is 40 minutes late, so 511 expects it at 7:00.
      const at = "2026-11-12T18:51:00-08:00";
      const { options } = await planFor({ from: SF, to: PA }, at, TZ);
      const sched = Date.parse("2026-11-12T18:20:00-08:00");
      const forty = viewOf(options, { 526: { delayMinutes: 40, expectedAt: iso(sched + 40 * 60_000) } });
      const rows = overlay(options, forty, Date.parse(at));
      expect(rows[0]).toMatchObject({ o: { train: 526, departsAt: sched }, status: "scheduled", delay: 40 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("without a live view, the schedule alone drops a train once its time has passed", () => {
    const at = "2026-11-12T18:22:00-08:00";
    expect(trains(overlay(pool(at).options, null, Date.parse(at)))).toEqual([154, 428, 156, 158, 160]);
  });

  it("keeps a cancelled train in the list until its scheduled time, and says Departed only when 511 does", () => {
    const { options } = pool(THURSDAY_EVENING);
    const rows = overlay(options, viewOf(options, { 154: { status: "cancelled" }, 428: { status: "departed" } }), now);
    expect(rows.map((r) => [r.o.train, r.status])).toEqual([[526, "scheduled"], [154, "cancelled"], [428, "departed"], [156, "scheduled"], [158, "scheduled"]]);
    // Past its scheduled time a cancelled train is simply gone.
    const at = "2026-11-12T18:26:00-08:00", later = pool(at).options;
    expect(trains(overlay(later, viewOf(later, { 154: { status: "cancelled" } }), Date.parse(at)))).not.toContain(154);
  });

  it("says why a row has gone, as 511 or the clock decided it (#150)", () => {
    const { options } = pool(THURSDAY_EVENING);
    const o = of(options, 526);
    expect(goneWhy(o, viewOf(options, { 526: { status: "departed" } }), "San Francisco")).toBe("511 says the 526 has left San Francisco, so it's no longer listed.");
    // No word from 511 (or only the timetable's): its time has passed. A late train goes when its expected time does.
    expect(goneWhy(o, null, "San Francisco")).toBe("The 526's departure time has passed, so it's no longer listed.");
    expect(goneWhy(o, viewOf(options, { 526: { status: "departed", provenance: "schedule" } }), "San Francisco")).toBe("The 526's departure time has passed, so it's no longer listed.");
    expect(goneWhy(o, viewOf(options, { 526: { delayMinutes: 4 } }), "San Francisco")).toBe("The 526's departure time has passed, so it's no longer listed.");
  });

  it("brings the alerts that name the train or either station, and no others", () => {
    const alert = (id: string, affects: object) => ({ id, severity: "minor", title: id, body: "", affects: { stationIds: [], trainNumbers: [], routeIds: [], ...affects }, startsAt: "2026-11-12T00:00:00-08:00", provenance: "live" });
    const { options } = pool(THURSDAY_EVENING);
    const view = viewOf(options, {}, [
      alert("a-train", { trainNumbers: [526] }), alert("a-origin", { stationIds: [SF] }), alert("a-dest", { stationIds: [PA] }),
      alert("a-other", { stationIds: ["millbrae"], trainNumbers: [999] }), alert("a-route", { routeIds: ["Express"] }),
    ]);
    expect(alertsFor(of(options, 526), { from: SF, to: PA }, view).map((a) => a.id)).toEqual(["a-train", "a-origin", "a-dest"]);
    expect(alertsFor(of(options, 154), { from: SF, to: PA }, view).map((a) => a.id)).toEqual(["a-origin", "a-dest"]);
    expect(alertsFor(of(options, 154), { from: SF, to: PA }, null)).toEqual([]);
  });
});

describe("the Cadence strip's label", () => {
  const train = (n: number, mins: number) => ({ train: n, time: "18:00", service: "local" as const, departsAt: Date.parse(THURSDAY_EVENING) + mins * 60_000 });
  const now = Date.parse(THURSDAY_EVENING);
  it("says how many trains and how far apart, not which times: the rows below have those", () => {
    expect(cadenceNote([train(1, 23), train(2, 28), train(3, 51)], now)).toBe("3 trains, 5 to 23 min apart");
    expect(cadenceNote([train(1, 10), train(2, 25), train(3, 40)], now)).toBe("3 trains, every 15 min");
    expect(cadenceNote([train(1, 10)], now)).toBe("1 train");
    expect(cadenceNote([], now)).toBeUndefined();
  });
  it("counts only trains inside the hour", () => {
    expect(cadenceNote([train(1, 10), train(2, 70)], now)).toBe("1 train");
  });
});

// Milestone 4: where the train is now, from its own trip view while its row is open. Only what 511 says: a stop's time
// appears only when 511 gave one, and nothing at all for another run, a train not under way, or one that has gone.
import type { TripView, TripStopView } from "@caltrip/data/live/browser";
import { whereNow } from "../src/lib/where";

describe("where a train is now", () => {
  const names: Record<string, string> = Object.fromEntries(caltrainData.stations.map((x) => [x.id, x.name]));
  const name = (id: string) => names[id] ?? id;
  const BASE = Date.parse("2026-11-12T17:30:00-08:00");
  // The 425 Limited from San Jose Diridon to San Francisco, the way 511's trip view lists it, with the first `gone` stops
  // departed. `said` is whether 511 reported those departures (`provenance: "live"`); with no trip update from 511 the
  // live service marks stops departed from the timetable alone once their time passes (`provenance: "schedule"`, #141).
  const trip = (gone: number, extra: Partial<TripView> = {}, live: Record<string, Partial<TripStopView>> = {}, said = true): TripView => {
    const t = train(425);
    return {
      asOf: iso(BASE), stale: false, source: "511", train: 425, service: "limited", direction: "nb", serviceDate: "2026-11-12", runsToday: true, status: gone ? "running" : "scheduled", position: null, alerts: [],
      stops: t.stops.map((s, i) => ({ stationId: s.stationId, departs: s.departs, scheduledAt: iso(Date.parse(`2026-11-12T${s.departs}:00-08:00`)), status: i < gone ? "departed" : "upcoming", provenance: i < gone && !said ? "schedule" : "live", ...live[s.stationId] })),
      ...extra,
    } as TripView;
  };
  const stopIds = train(425).stops.map((s) => s.stationId);
  const palo = stopIds.indexOf(PA);
  const PAIR = { from: PA, to: SF };
  // The rider boards at Palo Alto at its scheduled instant on 12 November.
  const o = { train: 425, departsAt: Date.parse(`2026-11-12T${train(425).stops[palo]!.departs}:00-08:00`) };

  it("counts the stops still to make before the rider's own: 2 stops away, 1 stop away", () => {
    // Departed Diridon; stops between there and Palo Alto are the train's next ones.
    const between = stopIds.slice(1, palo);
    expect(between.length).toBeGreaterThan(2);
    expect(whereNow(trip(1), o, PAIR, name, TZ)).toBe(`${between.length + 1} stops away`);
    expect(whereNow(trip(palo - 1), o, PAIR, name, TZ)).toBe("2 stops away");
    expect(whereNow(trip(palo), o, PAIR, name, TZ)).toBe("1 stop away");
  });

  it("counts only what 511 says: a departure the timetable alone marked says nothing, a 511 position counts (#141)", () => {
    // No trip update from 511: the service marks the stops departed as their times pass, and the trip "running".
    expect(whereNow(trip(1, {}, {}, false), o, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(palo - 1, {}, {}, false), o, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(palo + 3, {}, {}, false), o, PAIR, name, TZ)).toBeNull();
    // 511 reported the first departure; the timetable alone marked the rest: only Diridon counts.
    const first = { [stopIds[0]!]: { provenance: "live" as const } };
    expect(whereNow(trip(palo - 1, {}, first, false), o, PAIR, name, TZ)).toBe(`${palo} stops away`);
    // 511's position between two stops: it has left the first of them.
    const at = (between: [string, string], provenance: "live" | "schedule" = "live") =>
      ({ position: { train: 425, lat: 0, lon: 0, between, fraction: 0.5, asOf: iso(BASE), provenance } }) as Partial<TripView>;
    expect(whereNow(trip(2, at([stopIds[palo - 2]!, stopIds[palo - 1]!]), {}, false), o, PAIR, name, TZ)).toBe("2 stops away");
    // At a station: it has reached it, so that stop is still one to make.
    expect(whereNow(trip(2, at([stopIds[palo - 1]!, stopIds[palo - 1]!]), {}, false), o, PAIR, name, TZ)).toBe("2 stops away");
    // The timetable's own estimate of a position is not 511's.
    expect(whereNow(trip(2, at([stopIds[palo - 2]!, stopIds[palo - 1]!], "schedule"), {}, false), o, PAIR, name, TZ)).toBeNull();
    // Past the rider's stop by 511's position: where it left last, without a time 511 didn't give.
    expect(whereNow(trip(palo + 3, at([stopIds[palo + 1]!, stopIds[palo + 2]!]), {}, false), o, PAIR, name, TZ)).toBe(`Left ${name(stopIds[palo + 1]!)}`);
  });

  it("does not count a stop the train skips", () => {
    const skipped = { [stopIds[palo - 1]!]: { status: "skipped" as const } };
    expect(whereNow(trip(palo - 1, {}, skipped), o, PAIR, name, TZ)).toBe("1 stop away");
  });

  it("past the rider's stop: where it left last, with the time only when 511 gave one", () => {
    const k = palo + 2;
    expect(whereNow(trip(k + 1), o, PAIR, name, TZ)).toBe(`Left ${name(stopIds[k]!)}`);
    const withTime = { [stopIds[k]!]: { expectedAt: "2026-11-12T17:48:00-08:00", delayMinutes: 2, provenance: "live" as const } };
    expect(whereNow(trip(k + 1, {}, withTime), o, PAIR, name, TZ)).toBe(`Left ${name(stopIds[k]!)} at 5:48 PM`);
  });

  it("says nothing when it can't say: not under way, another run, cancelled, finished, past the rider's stop, no such stop", () => {
    expect(whereNow(trip(0), o, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(2), { ...o, departsAt: o.departsAt + 86_400_000 }, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(2, { status: "cancelled" }), o, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(stopIds.length, { status: "finished" }), o, PAIR, name, TZ)).toBeNull();
    expect(whereNow(trip(2), o, { from: "gilroy", to: SF }, name, TZ)).toBeNull();
    expect(whereNow(null, o, PAIR, name, TZ)).toBeNull();
  });

  it("says nothing once the train has passed the rider's destination", () => {
    // Riding Palo Alto to the stop two after it: the train has left that one too.
    const to = stopIds[palo + 2]!;
    expect(whereNow(trip(palo + 2), o, { from: PA, to }, name, TZ)).toBe(`Left ${name(stopIds[palo + 1]!)}`);
    expect(whereNow(trip(palo + 3), o, { from: PA, to }, name, TZ)).toBeNull();
  });
});
