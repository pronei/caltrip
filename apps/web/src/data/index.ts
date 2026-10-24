// Stand-in for @caltrip/data (docs/data.md): the screens import only from here, so swapping to the real
// package is a change to this one directory.
import type { Departure, Direction, Fare, HHMM, Train } from "./types";
import { ALERTS, CONNECTIONS, FARES, LIVE, LIVE_AGE_SECONDS, NOW, SAVED_TRIP, TRAINS } from "./scenario-2026-10-22";
import { STATIONS, stationById, stationName } from "./stations";

export type * from "./types";
export { ALERTS, CONNECTIONS, LIVE_AGE_SECONDS, NOW, SAVED_TRIP, STATIONS, TRAINS, stationById, stationName };

export const toMinutes = (t: HHMM): number => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const fromMinutes = (n: number): HHMM => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export const nowHHMM = (at: string = NOW): HHMM => at.slice(11, 16);
export const addMinutes = (t: HHMM, n: number): HHMM => fromMinutes(toMinutes(t) + n);
export const minutesUntil = (t: HHMM, at: string = NOW): number => toMinutes(t) - toMinutes(nowHHMM(at));

/** "18:20" → "6:20 PM"; `meridiem: false` → "6:20". */
export function formatTime(t: HHMM, { meridiem = true } = {}): string {
  const n = toMinutes(t);
  const h = Math.floor(n / 60) % 24;
  const out = `${h % 12 || 12}:${String(n % 60).padStart(2, "0")}`;
  return meridiem ? `${out} ${h < 12 ? "AM" : "PM"}` : out;
}
export const formatFare = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export const trainByNumber = (n: string): Train | undefined => TRAINS.find((t) => t.number === n);

function toDeparture(train: Train, from: string, to: string | undefined, at: string): Departure | undefined {
  const i = train.stops.findIndex((s) => s.stationId === from);
  if (i < 0) return undefined;
  const j = to ? train.stops.findIndex((s) => s.stationId === to) : -1;
  if (to && j <= i) return undefined;
  const live = LIVE[train.number]?.at === from ? LIVE[train.number] : undefined;
  const departs = train.stops[i].departs;
  const terminus = train.direction === "nb" ? "san-francisco" : train.stops.at(-1)!.stationId;
  const status: Departure["status"] = live?.status ?? (minutesUntil(departs, at) < 0 ? "departed" : "scheduled");
  return {
    train: train.number,
    service: train.service,
    departs,
    arrives: j > 0 ? train.stops[j].arrives ?? train.stops[j].departs : undefined,
    to: to ?? terminus,
    delayMinutes: status === "departed" ? undefined : live?.delayMinutes,
    track: status === "departed" ? undefined : live?.track,
    trackChangedFrom: live?.trackChangedFrom,
    status,
    provenance: live && status !== "departed" ? "illustrative" : "schedule",
  };
}

/** Trains from `from` to `to`, departed ones included (status "departed"), in departure order. */
export function trips(from: string, to: string, at: string = NOW): Departure[] {
  return TRAINS.map((t) => toDeparture(t, from, to, at)).filter((d): d is Departure => !!d)
    .sort((a, b) => toMinutes(a.departs) - toMinutes(b.departs));
}

/** The next trains from `from` to `to` after `at`. */
export const departures = (from: string, to: string, at: string = NOW): Departure[] =>
  trips(from, to, at).filter((d) => d.status !== "departed");

/** A station board for one direction, departed trains included. */
export function board(stationId: string, direction: Direction, at: string = NOW): Departure[] {
  return TRAINS.filter((t) => t.direction === direction).map((t) => toDeparture(t, stationId, undefined, at))
    .filter((d): d is Departure => !!d).sort((a, b) => toMinutes(a.departs) - toMinutes(b.departs));
}

/** Stops after `from` up to and including `to`, with times. */
export function stopsBetween(trainNumber: string, from: string, to: string) {
  const t = trainByNumber(trainNumber);
  if (!t) return [];
  const i = t.stops.findIndex((s) => s.stationId === from);
  const j = t.stops.findIndex((s) => s.stationId === to);
  if (i < 0 || j <= i) return [];
  return t.stops.slice(i + 1, j + 1).map((s) => ({ stationId: s.stationId, name: stationName(s.stationId), time: s.arrives ?? s.departs }));
}

/** Whether the schedule fixture knows every stop of this train (only 526 in the scenario). */
export const hasAllStops = (trainNumber: string): boolean => (trainByNumber(trainNumber)?.stops.length ?? 0) > 2;

export function fare(from: string, to: string): Fare | undefined {
  const f = FARES[`${from}>${to}`] ?? FARES[`${to}>${from}`];
  const a = stationById(from), b = stationById(to);
  if (!f || !a || !b) return undefined;
  return { cents: f.cents, zones: Math.abs(a.zone - b.zone) + 1, planned: f.planned };
}

export const alertsFor = (stationIds: string[], trainNumbers: string[]) =>
  ALERTS.filter((a) => a.affects.stationIds.some((s) => stationIds.includes(s)) || a.affects.trainNumbers.some((n) => trainNumbers.includes(n)));

/** Alerts in the order the Alerts screen uses: touches your trips → system-wide → planned. */
export function sortedAlerts(saved = SAVED_TRIP) {
  const mine = new Set(trips(saved.from, saved.to).map((d) => d.train));
  const rank = (a: (typeof ALERTS)[number]) =>
    a.affects.trainNumbers.some((n) => mine.has(n)) ? 0 : a.severity === "planned" ? 2 : 1;
  return ALERTS.map((a) => ({ alert: a, affectsYou: rank(a) === 0, rank: rank(a) })).sort((x, y) => x.rank - y.rank);
}

export const connectionsAt = (stationId: string) => CONNECTIONS[stationId] ?? [];
export const hasBoard = (stationId: string) => TRAINS.some((t) => t.stops[0].stationId === stationId);
