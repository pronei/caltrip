/**
 * The generic model of one rail, metro, tram or ferry system, whatever agency runs it and whichever feed it is read
 * from. Types only. The registry of systems and regions is `registry.ts`.
 */
import type { HHMM, ScheduleCalendar } from "../types.ts";

export type Mode = "rail" | "metro" | "tram" | "ferry" | "bus";

export type LngLat = [lon: number, lat: number];

/** How prominent a stop is among its region's: 0 first, 2 last. */
export type StationRank = 0 | 1 | 2;

/** A part of the country the map can show; a system may sit in more than one. */
export interface Region {
  id: string;
  name: string;
  bbox: [west: number, south: number, east: number, north: number];
  /** System ids, each in the registry. */
  systems: string[];
  /** Those of them whose data is in the repo, in the same order. */
  built: string[];
}

export interface System {
  id: string;
  name: string;
  mode: Mode;
  /** IANA name; every time in the system's trips is in it. */
  timezone: string;
  lines: Line[];
  stops: Stop[];
  /** Named stopping patterns a trip may run. */
  patterns: { id: string; name: string }[];
  fares: FarePolicy;
}

export interface Line {
  id: string;
  name: string;
  color: string;
  routes: { id: string; color: string; textColor: string }[];
  /** What each way is called, by GTFS direction_id. */
  directions: [string, string];
  /** The feed's route ids exactly as it writes them. */
  routeIds: string[];
  shape: LngLat[];
  /** Length of `shape` in metres. */
  lengthM: number;
  /** In travel order. */
  stops: { stop: string; alongM: number }[];
}

export interface Stop {
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** Set by the network builder, which sees the whole region; a single feed's read leaves it out. */
  rank?: StationRank;
  fareZone?: string;
  /** The feed's stop ids (platforms and parent), exactly as it writes them. */
  stopIds: string[];
  parentId?: string;
  /** Where a platform is comes only with a station made from stops that share a name (`byName` in `sources.ts`). */
  platforms?: { id: string; name: string; lon?: number; lat?: number; fareZone?: string }[];
  /** Trips call here, and at every call the feed lets nobody board or leave. */
  noBoarding?: true;
}

export interface Trip {
  id: string;
  line: string;
  direction: 0 | 1;
  /** What riders call it, such as a train number. */
  label?: string;
  /** One of the system's `patterns`. */
  pattern?: string;
  routeId: string;
  shapeId?: string;
  calendar: string;
  stops: { stop: string; departs: HHMM; arrives?: HHMM }[];
}

/** How a system charges, as far as its feed says. What can't be read is `none`, never a guess. */
export type FarePolicy =
  | { kind: "none" }
  | { kind: "flat"; adult: number; reduced?: Record<string, number> }
  | { kind: "zones"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> }
  | { kind: "pairs"; adult: Record<string, number>; reduced?: Record<string, Record<string, number>> };

export interface CoreFare {
  amount: number;
  currency: "USD";
  provenance: "schedule";
  zones?: number;
}

/** A line's track the way direction 1 runs. `Line.shape` is direction 0's. */
export interface BackTrack {
  shape: LngLat[];
  /** Length of `shape` in metres. */
  lengthM: number;
  /** The stops direction 1's trips call at, in the order they pass them, placed along this shape. */
  stops: { stop: string; alongM: number }[];
  /** The pieces of it that leave the line's own shape, each ending on it: with these drawn beside that shape, both directions' track is there once. */
  apart: LngLat[][];
}

/** One system as read from one GTFS feed. */
export interface SystemFeed {
  system: System;
  /** Each line's track the other way, by line id, for a source that asks (`bothWays`). A line that runs one way only has none. */
  back?: Record<string, BackTrack>;
  trips: Trip[];
  calendars: Record<string, ScheduleCalendar>;
  shapes: Record<string, LngLat[]>;
  agency: string;
  feed: { version: string; start: string; end: string; publisher: string };
  /** What the reader dropped, in words: rows of the feed that aren't in the output (such as a trip of a route the feed doesn't have), and a served platform's link to a station the feed doesn't have. */
  notes: string[];
  /** What the reader could not order, in words: trips that pass a line's stops in another order than the line lists them. Nothing is dropped for it. */
  lineNotes: string[];
}
