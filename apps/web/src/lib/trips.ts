/**
 * Trips for any station pair, in islands: fetch the origin's /schedule/<id>.json (one per station, built from the
 * GTFS) and ask @caltrip/data's pair queries. Every time here is from the published schedule; nothing live.
 * The Now hero's late-night rules are in hero.ts.
 */
import { localParts, nextTrips, pairSource, shiftDate, tripsOn, type OriginFile, type PairSource, type PairTrip } from "@caltrip/data";
import type { DepartureRowProps, Service, TimetableRow } from "@caltrip/ui";
import { clockMinutes } from "./clock";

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

/** Plan's options for a pair at `at`: the next five, `dep` on the moment's clock, and the next hour for the Cadence. */
export async function planFor(p: Pair, at: string, timeZone: string) {
  const o = await loadOrigin(p.from);
  const t = new Date(at).getTime(), start = clockMinutes(at, timeZone);
  const trips = nextTrips(o.src, p.from, p.to, at, { limit: 8 });
  return {
    options: trips.slice(0, 5).map((d) => ({ train: d.train, service: svc(d.service) as Service, departs: d.departs, arrives: d.arrives, dep: start + Math.round((d.departsAt - t) / 60_000) })),
    cadence: trips.filter((d) => d.departsAt - t <= 3_600_000).map((d) => ({ time: d.departs, service: svc(d.service) as Service })),
    fare: fmtFare(o.fares[p.to]),
  };
}

/** The weekend day the Timetable shows from `now`: today on a Saturday or Sunday, otherwise the coming Saturday. */
export function weekendFrom(now: Date | string, timeZone = "America/Los_Angeles"): { date: string; label: string } {
  const p = localParts(now, timeZone);
  const date = p.weekday >= 5 ? p.date : shiftDate(p.date, 5 - p.weekday);
  const label = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  return { date, label };
}
