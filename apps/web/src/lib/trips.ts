/**
 * Trips for any station pair, in islands: fetch the origin's /schedule/<id>.json (one per station, built from the
 * GTFS) and ask @caltrip/data's pair queries. Every time here is from the published schedule; nothing live.
 * Also the Now hero's late-night rules (docs/screens.md › Late night), shared by the page and the island.
 */
import { firstDeparture, formatTime, lastDeparture, nextTrips, pairSource, type OriginFile, type PairSource, type PairTrip } from "@caltrip/data";
import type { DepartureRowProps, SavedTripProps } from "@caltrip/ui";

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
const at12 = (t: string) => formatTime(t, { meridiem: true });
const minutesFrom = (t: number, trip: PairTrip) => Math.round((trip.departsAt - t) / 60_000);

export type Hero = {
  trip: Omit<SavedTripProps, "now" | "onReverse" | "onStart" | "onRemind" | "reminded">;
  /** The late-night state, for tests and the page's provenance line. */
  state: "day" | "last" | "resumes" | "first";
};

/**
 * The Now hero for `pair` at `at`, from the schedule. When tonight's last train leaves within the hour it takes over
 * ("Last train tonight"); once it has gone the hero shows the first train back ("Service resumes at 4:55 AM"); and
 * the first train of the morning says so.
 */
export function heroAt(src: PairSource, fares: Record<string, number>, pair: Pair, at: Date, name: (id: string) => string, rides: number[]): Hero | null {
  const t = at.getTime();
  const next = nextTrips(src, pair.from, pair.to, at, { limit: 3 });
  const last = lastDeparture(src, pair.from, pair.to, at);
  const first = firstDeparture(src, pair.from, pair.to, at);
  const to = name(pair.to);
  let state: Hero["state"] = "day", eyebrow: string | undefined, notice: string | undefined;
  let hero = next[0];
  if (last && last.departsAt < t && first) {
    hero = first;
    const soon = first.departsAt - t <= 90 * 60_000;
    state = soon ? "first" : "resumes";
    eyebrow = soon ? "First train this morning" : `Service resumes at ${at12(first.departs)}`;
    notice = `The last train to ${to} left at ${at12(last.departs)}. Trains run again at ${at12(first.departs)}.`;
  } else if (last && last.departsAt - t <= 60 * 60_000) {
    state = "last";
    const isLast = hero && hero.train === last.train && hero.serviceDate === last.serviceDate;
    eyebrow = isLast ? "Last train tonight" : undefined;
    notice = isLast
      ? `This is the last train to ${to} tonight.${first ? ` After it, trains run again at ${at12(first.departs)}.` : ""}`
      : `The last train to ${to} tonight leaves at ${at12(last.departs)}.`;
  }
  if (!hero) return null;
  // Only the same night's (or morning's) trains: after the last train, nothing else is "also leaving".
  const also = nextTrips(src, pair.from, pair.to, hero.departsAt + 1, { limit: 2 }).filter((d) => d.serviceDate === hero.serviceDate);
  return {
    state,
    trip: {
      from: name(pair.from), to, train: hero.train, service: svc(hero.service), departs: hero.departs, arrives: hero.arrives,
      stops: hero.stops.map((s) => ({ name: name(s.stationId), time: s.arrives ?? s.departs, isYours: s.stationId === pair.to })),
      fare: fmtFare(fares[pair.to]), timeZone: src.timezone, source: "schedule", eyebrow, notice,
      startHref: rides.includes(hero.train) ? `/ride/${hero.train}` : undefined, reverseHref: `/plan?from=${pair.to}&to=${pair.from}`,
      alsoLeaving: also.map((d) => rowFor(d, t, rides)),
    },
  };
}

/** A trip as a DepartureRow ("arr. 7:14 PM", "in 28 min"). */
export const rowFor = (d: PairTrip, t: number, rides: number[]): DepartureRowProps => ({
  train: d.train, service: svc(d.service), departs: d.departs, arrives: d.arrives, minutesUntil: minutesFrom(t, d),
  href: rides.includes(d.train) ? `/ride/${d.train}` : undefined,
});
