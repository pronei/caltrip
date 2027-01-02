/**
 * A region's trips as its `timetable.json` writes them, and back to trips. Most trips of a line repeat one of a few
 * runs, so the file holds each run once, with the time every trip of it starts. A page may import this file; it reads
 * nothing but what it is given.
 */
import { addMinutes } from "../time.ts";
import type { HHMM, ScheduleCalendar } from "../types.ts";
import type { Trip } from "./types.ts";

/** The region's other file. Its builder is for build time; these are its types alone. */
export type { RegionLine, RegionNetwork, RegionStation, RegionSystem } from "./region.ts";

/** What a region's files were built from. Every one of them carries it. */
export interface RegionAbout {
  region: string;
  /** The systems read, joined by "+", and their feeds' versions in the same order. */
  feed: string;
  version: string;
  /** The day the feeds were fetched, "YYYY-MM-DD". */
  built: string;
  /** The ordinary Wednesday and Saturday, "YYYYMMDD", that stand for a weekday and a Saturday where one is counted; "" when the feeds share none. */
  weekday: string;
  saturday: string;
  sources: RegionSource[];
}

export interface RegionSource {
  system: string;
  agency: string;
  url: string;
  version: string;
  /** The first and last day the feed covers, "YYYYMMDD". */
  start: string;
  end: string;
  /** ISO time. */
  fetchedAt: string;
}

/** One run of a line: its stations, and how long after the start each comes. */
export interface TimedPattern {
  line: string;
  direction: 0 | 1;
  stops: string[];
  /** Minutes from the trip's start to leaving each stop: the first is 0. */
  departs: number[];
  /** The same to arriving, when any arrival differs from its departure. */
  arrives?: number[];
  /** By calendar, every trip that runs so, in order of its start: its id in the feed, its start on the service day, and what riders call it, if anything. */
  trips: Record<string, [id: string, start: HHMM, label?: string][]>;
}

export interface SystemTimetable {
  id: string;
  /** IANA name; every time here is in it. */
  timezone: string;
  calendars: Record<string, ScheduleCalendar>;
  patterns: TimedPattern[];
}

export interface RegionTimetable {
  about: RegionAbout;
  systems: SystemTimetable[];
}

export type TimedTrip = Pick<Trip, "id" | "line" | "direction" | "calendar" | "label" | "stops">;

/** Every trip of a system, written out. Its destination is its last stop. */
export function tripsOf({ patterns }: SystemTimetable): TimedTrip[] {
  return patterns.flatMap(({ line, direction, stops, departs, arrives, trips }) =>
    Object.entries(trips).flatMap(([calendar, runs]) => runs.map(([id, start, label]) => ({
      id, line, direction, calendar,
      ...(label ? { label } : {}),
      stops: stops.map((stop, i) => ({
        stop,
        departs: addMinutes(start, departs[i]!),
        ...(arrives && arrives[i] !== departs[i] ? { arrives: addMinutes(start, arrives[i]!) } : {}),
      })),
    }))));
}
