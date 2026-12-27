/** The Now hero for any pair and moment, with the late-night rules from docs/screens/now.md › Late night. Schedule only. */
import { firstDeparture, formatTime, lastDeparture, nextTrips, toLocalIso, type PairSource } from "@caltrip/data";
import type { LiveAlert, LiveDeparture, StationView } from "@caltrip/data/live/browser";
import type { SavedTripProps, StatusStripProps } from "@caltrip/ui";
import { alertTopic, groupAlerts, rememberedPairTrains, rememberPairTrains, staleWords, trainsAhead } from "./alerts";
import { fmtFare, loadOrigin, rowFor, svc, type Pair } from "./trips";

const at12 = (t: string) => formatTime(t, { meridiem: true });

export type Hero = {
  trip: Omit<SavedTripProps, "now" | "onReverse" | "onStart" | "onRemind" | "reminded" | "remind">;
  /** The late-night state, for tests and the page's provenance line. */
  state: "day" | "last" | "resumes" | "first";
  /** Epoch ms of the hero's departure and of each "also leaving" train's, to match live values to the run. */
  departsAt: number;
  /** The same departure as RFC 3339 with the line's own offset, as a reminder names it. */
  scheduledAt: string;
  alsoAt: number[];
  /** 511 says the hero's train is cancelled, or (by index) an "also leaving" train is. */
  cancelled?: boolean;
  alsoCancelled?: boolean[];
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
  // "at 5:52 AM" means the coming morning. A train on a later day (Gilroy on a Saturday: Monday's) names its day.
  const local = (ms: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: src.timezone, ...o }).format(ms);
  const ymd: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  const dayOf = (ms: number) => (ms - t > 12 * 3_600_000 && local(ms, ymd) !== local(t, ymd) ? local(ms, { weekday: "long" }) : null);
  const when = (d: { departs: string; departsAt: number }) => `${dayOf(d.departsAt) ? `${dayOf(d.departsAt)} ` : ""}at ${at12(d.departs)}`;
  if (last && last.departsAt < t && first) {
    hero = first;
    const soon = first.departsAt - t <= 90 * 60_000;
    state = soon ? "first" : "resumes";
    eyebrow = soon ? "First train this morning" : `Service resumes ${when(first)}`;
    notice = `The last train to ${to} left at ${at12(last.departs)}. Trains run again ${when(first)}.`;
  } else if (last && last.departsAt - t <= 60 * 60_000) {
    state = "last";
    const isLast = hero && hero.train === last.train && hero.serviceDate === last.serviceDate;
    eyebrow = isLast ? "Last train tonight" : undefined;
    notice = isLast
      ? `This is the last train to ${to} tonight.${first ? ` After it, trains run again ${when(first)}.` : ""}`
      : `The last train to ${to} tonight leaves at ${at12(last.departs)}.`;
  } else if (hero && dayOf(hero.departsAt)) {
    eyebrow = `Next train ${dayOf(hero.departsAt)}`;
  }
  if (!hero) return null;
  // Only the same night's (or morning's) trains: after the last train, nothing else is "also leaving".
  const also = nextTrips(src, pair.from, pair.to, hero.departsAt + 1, { limit: 2 }).filter((d) => d.serviceDate === hero.serviceDate);
  return {
    state,
    departsAt: hero.departsAt,
    scheduledAt: toLocalIso(hero.departsAt, src.timezone),
    alsoAt: also.map((d) => d.departsAt),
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
  // The pair's trains for the next few hours, for the strip below and the header's alerts count (lib/alerts.ts).
  rememberPairTrains(pair, trainsAhead(nextTrips(o.src, pair.from, pair.to, at), at));
  return heroAt(o.src, o.fares, pair, at, name, rides);
}

/** The trains serving `pair` from `at` to three hours on, from the origin's schedule file; remembered on the device (Alerts). */
export async function loadPairTrains(pair: Pair, at: Date): Promise<number[]> {
  const o = await loadOrigin(pair.from);
  const trains = trainsAhead(nextTrips(o.src, pair.from, pair.to, at), at);
  rememberPairTrains(pair, trains);
  return trains;
}

const runOf = (view: StationView | null, train: number, departsAt: number): LiveDeparture | undefined =>
  view?.departures.find((d) => d.train === train && Date.parse(d.scheduledAt) === departsAt && d.provenance !== "schedule");

/**
 * The hero with the live service's values: the delay on the hero and on each "also leaving" train, and countdowns
 * from 511's expected times. `source` says "live" only when 511 said something about one of these trains.
 */
export function withLive(hero: Hero, view: StationView | null, at: Date): Hero {
  const t = at.getTime();
  const own = runOf(view, Number(hero.trip.train), hero.departsAt);
  let live = Boolean(own);
  const alsoCancelled: boolean[] = [];
  const alsoLeaving = (hero.trip.alsoLeaving ?? []).map((row, i) => {
    const d = runOf(view, Number(row.train), hero.alsoAt[i]!);
    alsoCancelled[i] = d?.status === "cancelled";
    if (!d) return row;
    live = true;
    const when = d.expectedAt ? Date.parse(d.expectedAt) : hero.alsoAt[i]! + (d.delayMinutes ?? 0) * 60_000;
    return { ...row, delayMinutes: d.delayMinutes, minutesUntil: Math.round((when - t) / 60_000) };
  });
  return {
    ...hero, cancelled: own?.status === "cancelled", alsoCancelled,
    trip: { ...hero.trip, delayMinutes: own?.delayMinutes, alsoLeaving, source: live ? "live" : "schedule" },
  };
}

/** The trip as the tip reads it: the hero's times and delay, and the "also leaving" rows with theirs. */
export type TipTrip = {
  departs: string;
  arrives: string;
  delayMinutes?: number;
  alsoLeaving?: { departs: string; arrives?: string; delayMinutes?: number; service: string }[];
};
export type TipTrain = { departs: string; service: string; arrives: string; delayed: boolean; first: boolean };
/**
 * What the tip under the hero says. It shows only when it tells the rider something the list doesn't
 * (docs/screens/now.md › The hero): `later`, a train leaving after the hero's that arrives first; `late`, the hero's train is
 * late (with the later train that now gets there first, if one does); `cancelled`, the hero's train is cancelled
 * (with the next one). Arrivals count the live delay, and a cancelled "also leaving" train is never suggested.
 */
export type Tip =
  | { kind: "later"; hero: string; backup: TipTrain }
  | { kind: "late"; hero: string; lateBy: number; heroArrives: string; backup: TipTrain | null }
  | { kind: "cancelled"; hero: string; backup: TipTrain };

export function tipFor(trip: TipTrip, cancelled = false, alsoCancelled: readonly boolean[] = []): Tip | null {
  type Row = { departs: string; arrives: string; delayMinutes?: number; service: string };
  const arr = (r: { arrives: string; delayMinutes?: number }) => toMin(r.arrives) + Math.max(0, r.delayMinutes ?? 0);
  const rows = (trip.alsoLeaving ?? []).filter((r, i): r is Row => Boolean(r.arrives) && !alsoCancelled[i]);
  const heroAt = arr(trip);
  // `first`: it arrives no later than every other train in `others` (arrival minutes).
  const train = (r: Row, others: number[]): TipTrain => ({
    departs: r.departs, service: r.service, arrives: fromMin(arr(r)), delayed: (r.delayMinutes ?? 0) > 0, first: others.every((o) => o >= arr(r)),
  });
  const rest = (r: Row) => rows.filter((o) => o !== r).map(arr);
  // The later train that gets there soonest; it counts only if it beats the hero.
  const soonest = rows.reduce<Row | null>((b, r) => (!b || arr(r) < arr(b) ? r : b), null);
  const beats = soonest && arr(soonest) < heroAt ? soonest : null;
  if (cancelled) return rows[0] ? { kind: "cancelled", hero: trip.departs, backup: train(rows[0], rest(rows[0])) } : null;
  const late = Math.max(0, trip.delayMinutes ?? 0);
  if (late) return { kind: "late", hero: trip.departs, lateBy: late, heroArrives: fromMin(heroAt), backup: beats ? train(beats, [...rest(beats), heroAt]) : null };
  return beats ? { kind: "later", hero: trip.departs, backup: train(beats, [...rest(beats), heroAt]) } : null;
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/**
 * The route status strip from 511's alerts, grouped as the Alerts page groups them (`lib/alerts.ts` `groupAlerts`,
 * matching with `onTrip`): either station, the rider's trains, or the whole line. Planned work isn't news. Pass the
 * line-wide alerts (the live service's alerts topic, an `AlertsView`), not a station view's: the origin's stream
 * carries only alerts touching the origin, its trains, their routes and the whole line, so one naming only the
 * destination station would be missed (#113). "Across the line" is the most severe current alert not on the trip, or
 * "nothing right now" (the Alerts page's words for an empty group): the strip always has its second line, so it is the
 * same height whatever 511 sends, and the height Now holds for it while the alerts load (#135).
 * `old`, when the alerts are an old copy (the service says the feed is late, the connection is lost, or it is this
 * device's copy): when that copy was published (epoch ms), whether it is the device's, and the clock. The second line
 * then starts with how old, in the hero's words for stale times ("Stale · 12 min", `lib/alerts.ts` `staleWords`;
 * "· this device's last copy"), and the strip never shows the OK mark, since an old copy can't say the route is clear
 * (#157). Alerts it does hold keep their colour, with the age beside them.
 */
export type OldCopy = { asOf: number | null; cached: boolean; now: Date | null };
export function routeStatus(alerts: readonly LiveAlert[], pair: Pair, trains: number[], old?: OldCopy): Omit<StatusStripProps, "href"> {
  // The card's trains and the rest of the next three hours' (remembered by loadHero), as the Alerts page counts them.
  const { mine, line } = groupAlerts(alerts, pair, [...trains, ...rememberedPairTrains(pair)]);
  const elsewhere = line[0];
  // An elevator out of service is no delay (#119): it doesn't colour the strip, and when it is all there is, the
  // headline names it.
  const service = mine.filter((a) => !alertTopic(a));
  const topics = [...new Set(mine.map(alertTopic).filter(Boolean))];
  const n = mine.length, word = n === 1 ? "alert" : "alerts";
  const status = service.some((a) => a.severity === "major") ? "major" : service.length ? "minor" : "ok";
  return {
    status: old && status === "ok" ? "unknown" : status,
    headline: !n ? "Your route: no alerts from 511"
      : service.length || topics.length !== 1 ? `Your route: ${n} ${word} from 511`
      : `Your route: ${n} ${topics[0]!.toLowerCase()} ${word} from 511`,
    elsewhere: [old && `${staleWords(old.asOf, old.now)}${old.cached ? " · this device's last copy" : ""}`, `Across the line: ${elsewhere ? elsewhere.title : "nothing right now"}`].filter(Boolean).join(" · "),
  };
}
