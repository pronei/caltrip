/** The Now hero for any pair and moment, with the late-night rules from docs/screens.md › Late night. Schedule only. */
import { firstDeparture, formatTime, lastDeparture, nextTrips, type PairSource } from "@caltrip/data";
import type { SavedTripProps } from "@caltrip/ui";
import { fmtFare, loadOrigin, rowFor, svc, type Pair } from "./trips";

const at12 = (t: string) => formatTime(t, { meridiem: true });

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


/** Fetches the origin's schedule and works out the hero (null when no train runs between the two). */
export async function loadHero(pair: Pair, at: Date, name: (id: string) => string, rides: number[]) {
  const o = await loadOrigin(pair.from);
  return heroAt(o.src, o.fares, pair, at, name, rides);
}
