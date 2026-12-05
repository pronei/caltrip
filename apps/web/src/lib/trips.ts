/**
 * Trips for any station pair, in islands: fetch the origin's /schedule/<id>.json (one per station, built from the
 * GTFS) and ask @caltrip/data's pair queries. Every time here is from the published schedule; nothing live.
 * The Now hero's late-night rules are in hero.ts.
 */
import { localParts, nextTrips, pairSource, shiftDate, tripsOn, type OriginFile, type PairSource, type PairTrip } from "@caltrip/data";
import type { DepartureRowProps, Service, TimetableRow } from "@caltrip/ui";
import { clockMinutes } from "./clock";
import { LATE_SLACK } from "./board";

export type Pair = { from: string; to: string };
export type Origin = { src: PairSource; fares: Record<string, number>; feed: OriginFile["feed"] };

const cache = new Map<string, Promise<Origin>>();
/** One origin's schedule, fetched once per page. */
export function loadOrigin(id: string): Promise<Origin> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/schedule/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`schedule ${id}: ${r.status}`);
      return r.json() as Promise<OriginFile>;
    }).then((f) => ({ src: pairSource(f), fares: f.fares, feed: f.feed }));
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

/** The kit draws three services; weekend and South County trains stop like locals. */
export const svc = (s: string) => (s === "express" || s === "limited" ? s : "local") as "express" | "limited" | "local";
export const fmtFare = (n: number | undefined) => (n === undefined ? "–" : `$${n.toFixed(2)}`);
const minutesFrom = (t: number, trip: PairTrip) => Math.round((trip.departsAt - t) / 60_000);

/** A trip as a DepartureRow ("arr. 7:14 PM", "in 28 min"). */
export const rowFor = (d: PairTrip, t: number, rides: number[]): DepartureRowProps => ({
  train: d.train, service: svc(d.service), departs: d.departs, arrives: d.arrives, minutesUntil: minutesFrom(t, d),
  href: rides.includes(d.train) ? `/ride/${d.train}` : undefined,
});

/** Timetable rows for a pair: today 40 min back to 3 h ahead of `now`, and the whole weekend day. */
export async function timetableFor(p: Pair, now: string, weekendDate: string, rides: number[]) {
  const o = await loadOrigin(p.from);
  const t = new Date(now).getTime();
  const row = (d: PairTrip): TimetableRow => ({ train: d.train, service: svc(d.service), departs: d.departs, arrives: d.arrives, href: rides.includes(d.train) ? `/ride/${d.train}` : undefined });
  return {
    weekday: nextTrips(o.src, p.from, p.to, now, { departedWithin: 40 }).filter((d) => d.departsAt <= t + 3 * 3_600_000).map(row),
    weekend: tripsOn(o.src, p.from, p.to, weekendDate).map(row),
  };
}

/** One option on Plan: a trip from the published schedule, and what is true of its train. */
export type PlanOption = {
  train: number;
  service: Service;
  departs: string;
  arrives: string;
  /** Minutes on the moment's clock (past 1440 after midnight), so the bars share one axis. */
  dep: number;
  /** Epoch ms of the scheduled departure: with `train`, what 511's departures are matched on. */
  departsAt: number;
  /** Stops after the origin, up to and including the rider's: the station and the scheduled time the train is there. */
  stops: { id: string; time: string }[];
  /** Stations between the two that run that day but this train doesn't call at (an Express skips them). */
  skipped: number;
  /** Where the train's whole run starts and ends: station ids, either of which may lie beyond the rider's two. */
  origin: string;
  terminus: string;
  /** Scenario only: the fixture's illustrative delay. A real build takes delays from 511, never from here. */
  delayMinutes?: number;
};

/** One train in the next hour, for the Cadence strip; `train` and `departsAt` let a cancelled one be left out. */
export type PlanCadence = { time: string; service: Service; train: number; departsAt: number };

/**
 * Plan's options for a pair at `at`, from one origin's schedule: the next five (`dep` on the moment's clock), each with
 * its stops, what it skips and where it runs, and the next hour for the Cadence. `back` adds the trains that were due
 * up to that many minutes before `at`, first, for the ones 511 says are still to leave. Pure, so tests and the build share it.
 */
export function optionsFor(src: PairSource, p: Pair, at: string, timeZone: string, fares: Origin["fares"] = {}, back = 0) {
  const t = new Date(at).getTime(), start = clockMinutes(at, timeZone);
  // `dep` counts from the start of the moment's minute, as `start` does: a train at 12:55 is 12:55 at 12:35:37 too.
  const minuteStart = Math.floor(t / 60_000) * 60_000;
  const trips = nextTrips(src, p.from, p.to, at, { departedWithin: back });
  const late = trips.filter((d) => d.departsAt < t), upcoming = trips.filter((d) => d.departsAt >= t).slice(0, 8);
  const option = (d: PairTrip): PlanOption => ({
    train: d.train, service: svc(d.service) as Service, departs: d.departs, arrives: d.arrives, dep: start + Math.round((d.departsAt - minuteStart) / 60_000),
    departsAt: d.departsAt, stops: d.stops.map((x) => ({ id: x.stationId, time: x.arrives ?? x.departs })), skipped: d.skipped, origin: d.origin, terminus: d.terminus,
  });
  return {
    options: [...late, ...upcoming.slice(0, 5)].map(option),
    cadence: upcoming.filter((d) => d.departsAt - t <= 3_600_000).map((d): PlanCadence => ({ time: d.departs, service: svc(d.service) as Service, train: d.train, departsAt: d.departsAt })),
    fare: fmtFare(fares[p.to]),
  };
}

/**
 * Plan's options for a pair at `at`, from the origin's `/schedule/<id>.json`. They reach back as far as the station
 * board does (`LATE_SLACK`, an hour) for trains 511 may still expect: a train 40 minutes late stays a row until it
 * leaves, as it stays on the board (#143). 511's station view itself reaches 45 minutes back.
 */
export async function planFor(p: Pair, at: string, timeZone: string) {
  const o = await loadOrigin(p.from);
  return optionsFor(o.src, p, at, timeZone, o.fares, LATE_SLACK);
}

/** The weekend day the Timetable shows from `now`: today on a Saturday or Sunday, otherwise the coming Saturday. */
export function weekendFrom(now: Date | string, timeZone = "America/Los_Angeles"): { date: string; label: string } {
  const p = localParts(now, timeZone);
  const date = p.weekday >= 5 ? p.date : shiftDate(p.date, 5 - p.weekday);
  const label = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  return { date, label };
}
