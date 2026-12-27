/**
 * 511's alerts on the rider's screens: which touch the saved trip, where each one applies in words, and the notices a
 * station shows. Shared by the Alerts page, the Station page and its map sheet, Ride, Now's status strip and the
 * header's count (whose inline script in `components/SiteHeader.astro` repeats `onTrip` in a few lines; keep the two
 * the same).
 */
import type { AlertsFreshness, LiveAlert, LiveStatus } from "@caltrip/data/live/browser";
import type { Pair } from "./trips";

/** How far ahead a train counts as serving the rider's pair: an alert about it is "on your trip". */
export const TRAINS_AHEAD_MS = 3 * 3_600_000;
/** Where the device keeps the trains it last worked out for the saved pair, for the header's count. */
export const PAIR_TRAINS_KEY = "caltrip.pairTrains";

/** Current, as opposed to planned work that hasn't started. */
export const isCurrent = (a: LiveAlert): boolean => a.severity !== "planned";

/**
 * What an alert is about, in a word, when it isn't lateness (#119): 511 names an elevator as the stop of its
 * accessibility alerts and gives them severity `minor`, which AlertCard would otherwise call "Minor delay". For
 * AlertCard's `label`; undefined for everything else.
 */
export const alertTopic = (a: Pick<LiveAlert, "affects" | "effect">): "Elevator" | "Accessibility" | undefined =>
  a.affects.elevators?.length ? "Elevator" : a.effect === "accessibility-issue" ? "Accessibility" : undefined;

/**
 * On the rider's trip: it names either station of the pair, a train that serves the pair in the next few hours
 * (`trains`), or the whole agency. Planned work is never "on your trip" yet; it has its own group.
 */
export function onTrip(a: LiveAlert, pair: Pair, trains: readonly number[]): boolean {
  if (!isCurrent(a)) return false;
  const { stationIds, trainNumbers, agencyWide } = a.affects;
  return Boolean(agencyWide) || stationIds.includes(pair.from) || stationIds.includes(pair.to) || trainNumbers.some((n) => trains.includes(n));
}

/** One ride on one train: its two stations, and its run. */
export type RideTrip = Pair & {
  train: number;
  direction: "nb" | "sb";
  /** The GTFS route the train runs on ("Express", "Local Weekday"), where known. */
  route?: string;
  /** Whether the run is the service day's that 511 is reporting: its word on a train is about that run. */
  today: boolean;
  /** When the run starts and ends (epoch ms), where known. */
  run?: { starts: number; ends: number };
};

/** An elevator to the platform the other direction uses ("San Mateo Northbound" for a southbound train). */
const otherSide = (name: string, direction: RideTrip["direction"]) => (direction === "sb" ? /\bnorthbound\b/i : /\bsouthbound\b/i).test(name);

/**
 * On this ride: `onTrip` for its two stations and its train, narrowed to the one train a Ride page is about. An alert
 * about an elevator to the other direction's platform isn't; nor is one that is over before the run, or word about the
 * train when the page shows another day's run. One about the train's route is.
 */
export function onRide(a: LiveAlert, ride: RideTrip): boolean {
  if (!isCurrent(a)) return false;
  const { run, direction, train, route } = ride;
  if (run && (Date.parse(a.startsAt) > run.ends || (a.endsAt && Date.parse(a.endsAt) < run.starts))) return false;
  if (ride.today && route && a.affects.routeIds.includes(route)) return true;
  const { stationIds, elevators = [] } = a.affects;
  const reached = stationIds.filter((id) => {
    const here = elevators.filter((e) => e.stationId === id);
    return !here.length || here.some((e) => !otherSide(e.name, direction));
  });
  return onTrip({ ...a, affects: { ...a.affects, stationIds: reached } }, ride, ride.today ? [train] : []);
}

const rank = { major: 0, minor: 1, info: 2, planned: 3 } as const;
const byWeight = (a: LiveAlert, b: LiveAlert) => rank[a.severity] - rank[b.severity] || Date.parse(a.startsAt) - Date.parse(b.startsAt) || (a.id < b.id ? -1 : 1);

/** The Alerts page's three groups: on your trip, the rest that are current, and planned; each most severe first. */
export function groupAlerts(alerts: readonly LiveAlert[], pair: Pair, trains: readonly number[]) {
  const mine = alerts.filter((a) => onTrip(a, pair, trains)).sort(byWeight);
  return {
    mine,
    line: alerts.filter((a) => isCurrent(a) && !mine.includes(a)).sort(byWeight),
    planned: alerts.filter((a) => !isCurrent(a)).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}

const list = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * Where an alert applies, in words: "Elevator at San Mateo, northbound", "San Mateo and Hillsdale", "Trains 154 and
 * 156", "Express trains" or "Whole line". 511 names an elevator as the stop of an accessibility alert; its GTFS name
 * starts with the station's ("San Mateo Northbound").
 */
export function whereLabel(a: LiveAlert, name: (id: string) => string): string {
  const { stationIds, trainNumbers, routeIds, agencyWide, elevators = [] } = a.affects;
  const parts: string[] = [];
  for (const e of elevators) {
    const station = name(e.stationId);
    const which = e.name.startsWith(station) ? e.name.slice(station.length).trim() : e.name;
    parts.push(`Elevator at ${station}${which ? `, ${which.toLowerCase()}` : ""}`);
  }
  const stations = stationIds.filter((id) => !elevators.some((e) => e.stationId === id)).map(name);
  if (stations.length) parts.push(list(stations));
  if (trainNumbers.length) parts.push(`${trainNumbers.length === 1 ? "Train" : "Trains"} ${list(trainNumbers.map(String))}`);
  if (routeIds.length) parts.push(`${list(routeIds)} trains`);
  if (agencyWide || !parts.length) parts.push("Whole line");
  return parts.join(" · ");
}

/** A station's notices: current alerts about the station itself, not about a train and not planned (docs/screens/alerts.md › Elsewhere). */
export const stationNotices = (alerts: readonly LiveAlert[], stationId: string): LiveAlert[] =>
  alerts.filter((a) => isCurrent(a) && !a.affects.trainNumbers.length && a.affects.stationIds.includes(stationId)).sort(byWeight);

/** The trains serving the pair within TRAINS_AHEAD_MS of `at`, from trips sorted by departure (`nextTrips`). */
export const trainsAhead = (trips: readonly { train: number; departsAt: number }[], at: Date): number[] =>
  [...new Set(trips.filter((d) => d.departsAt <= at.getTime() + TRAINS_AHEAD_MS).map((d) => d.train))];

/** Keep the pair's trains on the device, for the header's count (which can't load a schedule in its few lines) and Now's strip. */
export function rememberPairTrains(pair: Pair, trains: number[]) {
  try {
    localStorage.setItem(PAIR_TRAINS_KEY, JSON.stringify({ from: pair.from, to: pair.to, trains, at: Date.now() }));
  } catch {
    /* not kept: the header counts stations and the whole line only */
  }
}

/** The pair's trains this device worked out in the last three hours, or none. */
export function rememberedPairTrains(pair: Pair): number[] {
  try {
    const c = JSON.parse(localStorage.getItem(PAIR_TRAINS_KEY) ?? "null") as { from: string; to: string; trains: number[]; at: number } | null;
    return c && c.from === pair.from && c.to === pair.to && Date.now() - c.at < TRAINS_AHEAD_MS ? c.trains : [];
  } catch {
    return [];
  }
}

/** An age as the live label words it: "8 s", "12 min" (the kit's `formatAge`). */
const age = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

/**
 * An old copy in the hero's words for stale times (the live label's "Stale · 12 min"): the copy published at `asOf`, at `now`;
 * "Stale" alone when its age isn't known.
 */
export function staleWords(asOf: string | number | null | undefined, now: Date | null): string {
  const at = typeof asOf === "string" ? Date.parse(asOf) : (asOf ?? NaN);
  return now && !Number.isNaN(at) ? `Stale · ${age(Math.max(0, Math.round((now.getTime() - at) / 1000)))}` : "Stale";
}

/**
 * Where a station or trip view's alerts came from, and how old they are when they aren't current, for the line under a
 * Station notice or a Ride alert: "From 511", "From 511 · Stale · 12 min", "This device's last copy from 511 · Stale ·
 * 2 h". The view's header follows trip updates, but its alerts come from 511's service-alerts copy, which can be hours
 * older: the service says how old (`alertsAsOf`, `alertsStale`, #158). A service older than those fields doesn't, and
 * then only a lost connection or this device's copy makes them stale; nothing is claimed about their age otherwise.
 */
export function alertsFrom(live: { view: AlertsFreshness | null; cached: boolean; status: LiveStatus; source: "511" | "replay" | null }, now: Date | null): string {
  const from = live.source === "replay" ? "a replayed 511 recording" : "511";
  const base = live.cached ? `This device's last copy from ${from}` : `From ${from}`;
  const stale = live.cached || live.status !== "live" || live.view?.alertsStale === true;
  return stale ? `${base} · ${staleWords(live.view?.alertsAsOf, now)}` : base;
}

/** Tell the header's count what this page worked out (the Alerts page knows the trains; the header may not). */
export const announceCount = (n: number) => dispatchEvent(new CustomEvent("caltrip:alerts", { detail: n }));
