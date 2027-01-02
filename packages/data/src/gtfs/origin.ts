/**
 * The per-origin schedule file (`/schedule/<origin>.json`): one station's trains with their onward stops and times,
 * grouped by service day (GTFS calendar), plus the fares from that station and the feed version. Built once per
 * station at build time; an island fetches the origin's file when the rider picks a pair and filters by destination
 * with `pair.ts`. It never carries another station's departures, so it stays small.
 */
import { fareBetween } from "../core/fares.ts";
import { caltrainFares } from "./caltrain-fares.ts";
import type { PairSource } from "./pair.ts";
import type { Direction, ScheduleCalendar, ScheduleData, Service, TrainStop } from "../types.ts";

export interface OriginFile {
  /** The station the file is for. */
  station: string;
  timezone: string;
  feed: { version: string; start: string; end: string };
  /** Service days by GTFS calendar id: when they run, and the trains leaving this station on them. */
  services: Record<string, ScheduleCalendar & {
    /** `stops` begin at this file's station; `origin` is where the train started, which is this station or one up the line. */
    trains: { number: number; service: Service; direction: Direction; origin: string; stops: TrainStop[] }[];
  }>;
  /** Adult Clipper fare from this station to each other station, dollars. */
  fares: Record<string, number>;
  provenance: "schedule";
}

/** Builds one station's file from the whole schedule. Build time only. */
export function originFile(data: ScheduleData, station: string): OriginFile {
  const origin = data.stations.find((s) => s.id === station);
  if (!origin) throw new Error(`Unknown station "${station}"`);
  const services: OriginFile["services"] = {};
  for (const t of data.trains) {
    const i = t.stops.findIndex((s) => s.stationId === station);
    if (i < 0 || i === t.stops.length - 1) continue;
    const cal = data.calendars[t.calendarId];
    if (!cal) continue;
    (services[t.calendarId] ??= { ...cal, trains: [] }).trains.push({ number: t.number, service: t.service, direction: t.direction, origin: t.stops[0]!.stationId, stops: t.stops.slice(i) });
  }
  for (const s of Object.values(services)) s.trains.sort((a, b) => a.stops[0]!.departs.localeCompare(b.stops[0]!.departs) || a.number - b.number);
  const policy = caltrainFares(data);
  const from = { id: station, fareZone: String(origin.zone) };
  const fares: Record<string, number> = {};
  for (const s of data.stations) {
    const amount = fareBetween(policy, from, { id: s.id, fareZone: String(s.zone) })?.amount;
    if (s.id !== station && amount !== undefined) fares[s.id] = amount;
  }
  return { station, timezone: data.timezone, feed: { version: data.feed.version, start: data.feed.start, end: data.feed.end }, services, fares, provenance: "schedule" };
}

/** An origin file as a source for the pair queries (`nextTrips`, `lastDeparture`, `firstDeparture`). */
export function pairSource(file: OriginFile): PairSource {
  const calendars: PairSource["calendars"] = {};
  const trains: PairSource["trains"] = [];
  for (const [calendarId, { trains: list, ...cal }] of Object.entries(file.services)) {
    calendars[calendarId] = cal;
    for (const t of list) trains.push({ ...t, calendarId });
  }
  return { timezone: file.timezone, calendars, trains };
}
