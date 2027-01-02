/**
 * A station's departures file, cut at build time from its region's trips (/sac/schedule/<system>-<station>.json): each
 * line each way, the departures of each calendar with where they go. Server-only: it reads whole timetables. Islands
 * read the file with stations/scheduled.ts.
 */
import type { RegionTimetable } from "@caltrip/data/region";
import { tripsOf } from "@caltrip/data/region";
import type { SystemId } from "@caltrip/data/network";
import { SHORT_NAME } from "../baymap/labels";
import type { ScheduleFile, Way } from "../stations/scheduled";
import type { StationsList } from "./stationsList";

/** A station's file name: its id, with nothing in it to escape. */
export const scheduleSlug = (id: string): string => id.replaceAll(":", "-");

type Region = {
  timetable: RegionTimetable;
  list: StationsList;
  /** What each line calls its two ways, by GTFS direction_id. */
  ways: ReadonlyMap<string, readonly [string, string]>;
  /** Stations where no trip lets a rider on or off. */
  closed: ReadonlySet<string>;
};

/**
 * Every station's file, by id. A trip's last call is an arrival, so it isn't a departure, and a station no rider can
 * board at has no file.
 */
export function stationSchedules({ timetable, list, ways: names, closed }: Region): Map<string, ScheduleFile> {
  const name = new Map(list.stations.map((s) => [s.id, s.name])), files = new Map<string, ScheduleFile>();
  for (const system of timetable.systems) {
    const source = timetable.about.sources.find((s) => s.system === system.id)!;
    /** station → line, as an index into the list's, and direction → the way. */
    const at = new Map<string, Map<string, Way>>();
    for (const trip of tripsOf(system)) {
      const i = list.lines.findIndex((l) => l.id === trip.line), line = list.lines[i]!, key = `${i}|${trip.direction}`;
      const to = name.get(trip.stops.at(-1)!.stop)!;
      for (const { stop, departs } of trip.stops.slice(0, -1)) {
        if (closed.has(stop)) continue;
        const ways = at.get(stop) ?? at.set(stop, new Map()).get(stop)!;
        const way = ways.get(key) ?? ways.set(key, { label: line.label, said: line.said, color: line.color, toward: names.get(line.id)![trip.direction], to: [], times: {} }).get(key)!;
        if (!way.to.includes(to)) way.to.push(to);
        (way.times[trip.calendar] ??= []).push([departs, way.to.indexOf(to)]);
      }
    }
    for (const [id, ways] of at) {
      for (const w of ways.values()) for (const times of Object.values(w.times)) times.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      files.set(id, {
        id, by: SHORT_NAME[system.id as SystemId], timezone: system.timezone,
        feed: { version: source.version, start: source.start, end: source.end }, calendars: system.calendars,
        ways: [...ways].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })).map(([, w]) => w),
      });
    }
  }
  return files;
}
