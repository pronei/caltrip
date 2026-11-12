/**
 * What the screens ask of @caltrip/data, at build time. Times, stops, stations, zones and fares come from
 * the published GTFS (`@caltrip/data/caltrain`); the real-time layer (tracks, delays, boarding, alerts,
 * connection times, facilities) is the illustrative fixture scenario.
 *
 * Imports ~350 KB of schedule JSON: use it in Astro frontmatter only and hand islands plain props.
 */
import { addMinutes, formatTime, fromMinutes, localParts, shiftDate, TIMEZONE, toMinutes, tripsOn, type Departure, type Direction, type HHMM, type Station } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import * as fx from "@caltrip/data/fixtures";

export { addMinutes, formatTime, toMinutes };
export type { Departure, Direction, Station };
export { NOW, SAVED_TRIP, SERVICE_DATE, LIVE_AGE_SECONDS } from "@caltrip/data/fixtures";
export const TIME_ZONE = TIMEZONE;

/** The scenario's window on the day: trains that left in the last 40 minutes through the next three hours. */
const BEFORE = 40, AHEAD = 180;
const nowMinutes = Math.floor(localParts(fx.NOW, TIMEZONE).minutes);
const inWindow = (d: Departure) => toMinutes(d.departs) <= nowMinutes + AHEAD;

export const STATIONS: Station[] = caltrain.stations.map((s) => ({ ...s, facilities: fx.facilities[s.id] ?? {} }));
export const stationName = (id: string): string => caltrain.station(id)?.name ?? id;
export const nowHHMM = (): HHMM => fromMinutes(nowMinutes);
export const minutesUntil = (t: HHMM): number => toMinutes(t) - nowMinutes;
export const formatFare = (amount: number): string => `$${amount.toFixed(2)}`;
export const svc = (s: string) => (s === "express" || s === "limited" ? s : "local") as "express" | "limited" | "local";

/** The train as it runs on the scenario's service date. */
export const train = (number: number) => caltrain.train(number, fx.SERVICE_DATE);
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

/** Trains with a /ride/N page: every train running on the scenario's service day (islands link to any of them). */
export function rideTrains(): number[] {
  return [...new Set(caltrain.trainsOn(fx.SERVICE_DATE).map((t) => t.number))].sort((a, b) => a - b);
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

/** Alerts in the order the Alerts screen uses: touches your trips → system-wide → planned. */
export function sortedAlerts(saved = fx.SAVED_TRIP) {
  const mine = new Set(trips(saved.from, saved.to).map((d) => d.train));
  const rank = (a: (typeof fx.alerts)[number]) =>
    a.affects.trainNumbers.some((n) => mine.has(n)) ? 0 : a.severity === "planned" ? 2 : 1;
  return fx.alerts.map((a) => ({ alert: a, affectsYou: rank(a) === 0, rank: rank(a) })).sort((x, y) => x.rank - y.rank);
}

export const connectionsAt = (stationId: string) => fx.connections[stationId] ?? [];

/** Alerts about the station itself (not a train, not planned): the notice under a station page's header. */
export const stationNotices = (stationId: string) =>
  fx.alerts.filter((a) => a.severity !== "planned" && !a.affects.trainNumbers.length && a.affects.stationIds.includes(stationId));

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
