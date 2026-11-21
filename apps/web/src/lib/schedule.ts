/**
 * What the screens ask of @caltrip/data, at build time. Times, stops, stations, zones and fares come from
 * the published GTFS (`@caltrip/data/caltrain`). With the scenario on (`PUBLIC_SCENARIO=1`, lib/mode.ts) pages
 * render its moment and its illustrative real-time layer (tracks, delays, boarding, alerts, connection times,
 * facilities) from the fixture; otherwise they render only what is true all day (the day's timetables, below) and
 * islands work out "now" after hydration.
 *
 * Imports ~350 KB of schedule JSON: use it in Astro frontmatter only and hand islands plain props.
 */
import { addMinutes, formatTime, fromMinutes, localParts, nearestStops, shiftDate, TIMEZONE, toMinutes, tripsOn, type Departure, type Direction, type HHMM, type Station } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import * as fx from "@caltrip/data/fixtures";
import type { BarStation } from "../components/StationBar";
import { SCENARIO } from "./mode";
import { miles } from "./places";

export { addMinutes, formatTime, toMinutes };
export type { Departure, Direction, Station };
export { NOW, SAVED_TRIP, SERVICE_DATE, LIVE_AGE_SECONDS } from "@caltrip/data/fixtures";
export const TIME_ZONE = TIMEZONE;

/** The scenario's window on the day: trains that left in the last 40 minutes through the next three hours. */
const BEFORE = 40, AHEAD = 180;
const nowMinutes = Math.floor(localParts(fx.NOW, TIMEZONE).minutes);
const inWindow = (d: Departure) => toMinutes(d.departs) <= nowMinutes + AHEAD;

export const STATIONS: Station[] = caltrain.stations.map((s) => ({ ...s, facilities: SCENARIO ? (fx.facilities[s.id] ?? {}) : {} }));

/**
 * The stations as the station bar's pickers need them, in line order. `reach` has a bit for each station a train runs to
 * from here without a change, on any service day of the feed (one bit per station: the line's 31 fit). A station no train
 * calls at (Stanford is event-only) gets `unserved`: why, and the nearest station with trains in a straight line.
 */
export const PICKER_STATIONS: BarStation[] = (() => {
  const ids = caltrain.stations.map((s) => s.id);
  const reach = ids.map(() => 0);
  for (const t of caltrainData.trains) {
    const on = t.stops.map((x) => ids.indexOf(x.stationId)).filter((i) => i >= 0);
    const bits = on.reduce((m, i) => m | (1 << i), 0);
    for (const i of on) reach[i]! |= bits;
  }
  const served = caltrain.stations.filter((_, i) => reach[i]).map((s) => ({ ...s, agency: "caltrain" as const }));
  return caltrain.stations.map((s, i) => {
    const near = reach[i] ? undefined : nearestStops(s, served, 1)[0];
    return {
      id: s.id, name: s.name, zone: s.zone, lat: s.lat, lon: s.lon, reach: reach[i]!,
      ...(s.short !== s.name ? { short: s.short } : {}),
      ...(s.express ? { express: true } : {}),
      ...(near ? { unserved: `No regular service. ${near.stop.name} is ${miles(near.metres)} away.` } : {}),
    };
  });
})();
export const stationName = (id: string): string => caltrain.station(id)?.name ?? id;
export const nowHHMM = (): HHMM => fromMinutes(nowMinutes);
export const minutesUntil = (t: HHMM): number => toMinutes(t) - nowMinutes;
export const formatFare = (amount: number): string => `$${amount.toFixed(2)}`;
export const svc = (s: string) => (s === "express" || s === "limited" ? s : "local") as "express" | "limited" | "local";

/** The train as it runs on the scenario's service date; without the scenario, its year-round timetable. */
export const train = (number: number) => (SCENARIO ? caltrain.train(number, fx.SERVICE_DATE) : caltrain.train(number));
/** Every timetable a train number runs to (year-round, holidays, modified days), with its calendar. */
export const trainRuns = (number: number) => caltrainData.trains.filter((t) => t.number === number).map((t) => ({ train: t, calendar: caltrainData.calendars[t.calendarId]! }));
/** Station id of the train's last stop. */
export const terminus = (number: number): string | undefined => train(number)?.stops.at(-1)?.stationId;

const opts = { realtime: fx.realtime, departedWithin: BEFORE };

/** Trains from `from` to `to` in the scenario window, departed ones included (status "departed"). */
export const trips = (from: string, to: string): Departure[] => caltrain.departures(from, to, fx.NOW, opts).filter(inWindow);

/** The next trains from `from` to `to`. */
export const departures = (from: string, to: string): Departure[] => trips(from, to).filter((d) => d.status !== "departed");

/** A station board for one direction in the scenario window, departed trains included. */
export const board = (stationId: string, direction: Direction): Departure[] =>
  caltrain.departures(stationId, null, fx.NOW, { ...opts, direction }).filter(inWindow);

/** A station page's board: the last 10 minutes of departed trains, then the next 90 minutes. */
export const stationBoard = (stationId: string, direction: Direction): Departure[] =>
  board(stationId, direction).filter((d) => minutesUntil(d.departs) >= -10 && minutesUntil(d.departs) <= 90);

/** Trains with a /ride/N page: every train running on the scenario's service day, or without it every train in the feed. */
export function rideTrains(): number[] {
  const list = SCENARIO ? caltrain.trainsOn(fx.SERVICE_DATE) : caltrainData.trains;
  return [...new Set(list.map((t) => t.number))].sort((a, b) => a - b);
}

/** Stops after `from` up to and including `to`, with names and times. */
export const stopsBetween = (number: number, from: string, to: string) =>
  caltrain.stopsBetween(train(number)!, from, to).map((s) => ({ stationId: s.stationId, name: stationName(s.stationId), time: s.arrives ?? s.departs }));

export const fare = (from: string, to: string) => caltrain.fare(from, to);

/** The weekend day the Timetable shows: the Saturday after the scenario's date. */
export const WEEKEND_DATE = (() => {
  let d = fx.SERVICE_DATE;
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 6) d = shiftDate(d, 1);
  return d;
})();
/** A whole weekend day's trains from `from` to `to`, from the schedule. */
export const weekendTrips = (from: string, to: string) => tripsOn(caltrainData, from, to, WEEKEND_DATE);

/** The trip is in the real-time feed but has no track yet at this station. */
export const trackPending = (d: Departure, stationId: string): boolean =>
  !d.track && d.status !== "departed" && fx.realtime.trips.some((t) => t.train === d.train && t.stops.some((s) => s.stationId === stationId));

/** Alerts in the order the Alerts screen uses: touches your trips → system-wide → planned. The scenario's only. */
export function sortedAlerts(saved = fx.SAVED_TRIP) {
  if (!SCENARIO) return [];
  const mine = new Set(trips(saved.from, saved.to).map((d) => d.train));
  const rank = (a: (typeof fx.alerts)[number]) =>
    a.affects.trainNumbers.some((n) => mine.has(n)) ? 0 : a.severity === "planned" ? 2 : 1;
  return fx.alerts.map((a) => ({ alert: a, affectsYou: rank(a) === 0, rank: rank(a) })).sort((x, y) => x.rank - y.rank);
}

/** The scenario's connections (illustrative next departures), or none: pages then use the GTFS routes (map/connections.ts). */
export const connectionsAt = (stationId: string) => (SCENARIO ? (fx.connections[stationId] ?? []) : []);

/** Alerts about the station itself (not a train, not planned): the notice under a station page's header. The scenario's only. */
export const stationNotices = (stationId: string) =>
  SCENARIO ? fx.alerts.filter((a) => a.severity !== "planned" && !a.affects.trainNumbers.length && a.affects.stationIds.includes(stationId)) : [];

/** The minor connections as one line: "Amtrak Coast Starlight and Thruway, Greyhound, Monterey-Salinas Transit". */
export function alsoConnections(list: { agency: string; name: string; href?: string }[]) {
  const byAgency = new Map<string, { label: string; href?: string }>();
  for (const c of list) {
    const prev = byAgency.get(c.agency);
    if (prev) prev.label += ` and ${c.name.replace(`${c.agency} `, "")}`;
    else byAgency.set(c.agency, { label: c.name, href: c.href });
  }
  return [...byAgency.values()];
}

// ── What is true all day: the published timetables, for pages that can't know the moment ────────────────────────

const ymd = (d: string) => d.replaceAll("-", "");
/** Dates any calendar adds or removes: holidays and modified days, never "typical". */
const exceptions = new Set(Object.values(caltrainData.calendars).flatMap((c) => [...c.added, ...c.removed]));
/** Today in the line's time zone when the site is built, or the feed's first day if that is later. */
const buildDay = (() => {
  const today = localParts(Date.now(), TIMEZONE).date;
  const start = caltrainData.feed.start.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
  return today > start ? today : start;
})();
/** The first ordinary date on or after the build day with this weekday (0 = Monday): no holiday, no modified service. */
function typical(weekday: number): string {
  let d = buildDay;
  for (let i = 0; i < 60; i++, d = shiftDate(d, 1)) {
    if (localParts(`${d}T12:00:00Z`, "UTC").weekday === weekday && !exceptions.has(ymd(d))) return d;
  }
  return d;
}
/** A typical weekday (a Wednesday) and a Saturday: the two timetables a page without a moment shows. */
export const TYPICAL = { weekday: typical(2), weekend: typical(5) };
/** "Jan 31, 2027": the last day of the published feed. */
export const FEED_END = new Date(`${caltrainData.feed.end.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export type DayRow = { train: number; service: Departure["service"]; departs: string; arrives?: string; to?: string };
/** Every train from `from` to `to` on `date`, from the schedule. */
export const pairDay = (from: string, to: string, date: string): DayRow[] =>
  tripsOn(caltrainData, from, to, date).map((d) => ({ train: d.train, service: d.service, departs: d.departs, arrives: d.arrives }));
/** Every train leaving a station on `date` in one direction, with where it goes. */
export function stationDay(stationId: string, direction: Direction, date: string): DayRow[] {
  return caltrain
    .trainsOn(date)
    .filter((t) => t.direction === direction)
    .flatMap((t) => {
      const i = t.stops.findIndex((x) => x.stationId === stationId);
      if (i < 0 || i === t.stops.length - 1) return [];
      return [{ train: t.number, service: t.service, departs: t.stops[i]!.departs, to: stationName(t.stops.at(-1)!.stationId) }];
    })
    .sort((a, b) => toMinutes(a.departs) - toMinutes(b.departs) || a.train - b.train);
}
