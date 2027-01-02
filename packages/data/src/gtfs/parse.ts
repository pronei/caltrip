/**
 * GTFS CSV → compact `ScheduleData` JSON. Pure: takes the feed's files as text,
 * so the script (network + unzip) and tests (fixture text) share it.
 */
import { readSystem } from "../core/read.ts";
import { systemEntry } from "../core/registry.ts";
import { sourceOf } from "../core/sources.ts";
import type { ScheduleData } from "../types.ts";
import { caltrainSchedule } from "./caltrain-view.ts";
import type { GtfsFiles } from "./tables.ts";

export { stationName } from "./caltrain-view.ts";
export { gtfsTime, parseCsv, simplify, slug, type GtfsFiles } from "./tables.ts";

export interface ParseOptions {
  operator: string;
  fetchedAt?: string;
  /** Shape simplification tolerance in metres. */
  shapeTolerance?: number;
}

/** Parses a Caltrain GTFS feed into the compact schedule the app, tests and `services/live` read. */
export function parseGtfs(files: GtfsFiles, opts: ParseOptions): ScheduleData {
  // A station with no scheduled trains, such as Stanford, is still a station.
  const read = readSystem(files, systemEntry("caltrain")!, sourceOf("caltrain")!, { shapeTolerance: opts.shapeTolerance, keepUnserved: true });
  return caltrainSchedule(read, files, opts);
}
