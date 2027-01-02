/**
 * Builds a region's files from its systems' reads: the network, in the shape of the Bay's `network.json`, and the trips
 * with times. Pure, and for build time only: it must not be imported from `src/index.ts`, `network/index.ts` or anything
 * under `apps/web/src`, except for its types.
 *
 * The same feeds build the same files, apart from when they were fetched.
 */
import { runsOn, shiftDate } from "../gtfs/pair.ts";
import { round } from "../gtfs/tables.ts";
import { toMinutes } from "../time.ts";
import type { RegionAbout, RegionTimetable, SystemTimetable, TimedPattern } from "./timetable.ts";
import type { BackTrack, FarePolicy, Line, Region, StationRank, Stop, SystemFeed, Trip } from "./types.ts";

type Placed = { station: string; alongM: number }[];

/** A line as the Bay's network writes it, with what its directions are called and its track the other way. */
export type RegionLine = Omit<Line, "stops" | "routes"> & { stops: Placed; back?: Omit<BackTrack, "stops"> & { stops: Placed } };

/** A station as the Bay's network writes it, with its platforms. */
export type RegionStation = Pick<Stop, "id" | "name" | "lon" | "lat" | "stopIds" | "noBoarding"> & {
  rank: StationRank;
  platforms?: { id: string; name: string; lon?: number; lat?: number }[];
};

export interface RegionSystem {
  id: string;
  /** 511 operator ids: none, since a region's systems are read from their agencies' own feeds. */
  operators: string[];
  fares: FarePolicy;
  lines: RegionLine[];
  stations: RegionStation[];
}

export interface RegionNetwork {
  about: RegionAbout;
  systems: RegionSystem[];
  /** The Bay's file says here which systems a Caltrain station connects to. A region without Caltrain has none. */
  interchanges: Record<string, string[]>;
}

export interface RegionFiles {
  network: RegionNetwork;
  timetable: RegionTimetable;
}

/** One system's read, and where and when its feed was fetched. */
export interface RegionRead {
  read: SystemFeed;
  url: string;
  fetchedAt: string;
}

/** `ranks` of `tools/map/lib/network.mjs`, so that a station is ranked by one rule in every region. `trips` counts a weekday's trips by station. */
export type Ranks = (systems: { id: string; lines: RegionLine[]; stations: Omit<RegionStation, "rank">[]; trips: Map<string, number> }[], interchanges: Record<string, string[]>) => Map<string, StationRank>;

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const at5 = (n: number): number => round(n, 5);

/** The region's two files. Throws, with every reason, rather than build from a feed it can't read whole. */
export function buildRegion(region: Region, reads: RegionRead[], ranks: Ranks): RegionFiles {
  const wrong = reads.flatMap(({ read }) => problems(region, read));
  if (wrong.length) throw new Error(wrong.join("\n"));

  const about = aboutOf(region, reads);
  const systems = reads.map(({ read: { system, trips, calendars, back } }) => ({
    id: system.id,
    operators: [],
    fares: system.fares,
    lines: system.lines.map((l) => lineOf(l, back?.[l.id])).sort((a, b) => byCode(a.id, b.id)),
    stations: system.stops.map(stationOf),
    trips: callsOn(about.weekday, trips, calendars),
  }));
  const rankOf = ranks(systems, {});
  return {
    network: {
      about,
      systems: systems.map(({ trips: _, stations, ...system }) => ({
        ...system,
        stations: stations.map(({ id, name, lon, lat, ...rest }) => ({ id, name, lon, lat, rank: rankOf.get(id)!, ...rest })),
      })),
      interchanges: {},
    },
    timetable: { about, systems: reads.map(({ read }) => timesOf(read)) },
  };
}

/** Why a read can't be a region's file. */
function problems({ bbox: [west, south, east, north] }: Region, { system, notes }: SystemFeed): string[] {
  const on = new Set(system.lines.flatMap((l) => l.stops.map((s) => s.stop)));
  const names = new Set(system.stops.map((s) => s.name));
  return [
    ...notes.map((n) => `${system.id}: ${n}`),
    ...system.stops.filter((s) => s.lon < west || s.lon > east || s.lat < south || s.lat > north).map((s) => `${s.id} is outside the region's box`),
    ...system.stops.filter((s) => !on.has(s.id)).map((s) => `${s.id} is on no line`),
    // A way no trip runs has no name; any other is called by the station it ends at, never by a headsign.
    ...system.lines.flatMap((l) => l.directions.filter((d) => d && !names.has(d)).map((d) => `${l.id}: the direction "${d}" names no station`)),
  ];
}

function lineOf({ routes: _, stops, directions, ...line }: Line, back: BackTrack | undefined): RegionLine {
  return {
    ...line,
    directions: directions.map((d) => (d ? `to ${d}` : "")) as [string, string],
    stops: placed(stops),
    ...(back ? { back: { ...back, stops: placed(back.stops) } } : {}),
  };
}

const placed = (stops: Line["stops"]): Placed => stops.map(({ stop, alongM }) => ({ station: stop, alongM }));

/** Zones are left out: they mean nothing to a rider without a fare to go with them. */
function stationOf({ id, name, lon, lat, stopIds, platforms, noBoarding }: Stop): Omit<RegionStation, "rank"> {
  return {
    id, name, lon: at5(lon), lat: at5(lat), stopIds,
    ...(platforms ? { platforms: platforms.map((p) => ({ id: p.id, name: p.name, ...(p.lon === undefined || p.lat === undefined ? {} : { lon: at5(p.lon), lat: at5(p.lat) }) })) } : {}),
    ...(noBoarding ? { noBoarding } : {}),
  };
}

/** How many of a date's trips call at each station, a trip counted once however often it passes. */
function callsOn(date: string, trips: Trip[], calendars: SystemFeed["calendars"]): Map<string, number> {
  const count = new Map<string, number>();
  for (const t of trips) {
    if (!date || !calendars[t.calendar] || !runsOn(calendars[t.calendar]!, dashed(date))) continue;
    for (const stop of new Set(t.stops.map((s) => s.stop))) count.set(stop, (count.get(stop) ?? 0) + 1);
  }
  return count;
}

const dashed = (ymd: string): string => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}`;

/** The calendars a system's own trips run on: a feed's others are another system's. */
function calendarsOf({ trips, calendars }: SystemFeed): SystemFeed["calendars"] {
  const used = new Set(trips.map((t) => t.calendar));
  return Object.fromEntries(Object.entries(calendars).filter(([id]) => used.has(id)));
}

/** The first and last day a read covers: the feed's own, or its calendars' where it gives none. */
function span(read: SystemFeed): { start: string; end: string } {
  const days = Object.values(calendarsOf(read)).flatMap((c) => [c.start, c.end, ...c.added]).filter(Boolean).sort();
  return { start: read.feed.start || days[0] || "", end: read.feed.end || days.at(-1) || "" };
}

function aboutOf(region: Region, reads: RegionRead[]): RegionAbout {
  const ordinary = (day: number): string => ordinaryDay(reads.map(({ read }) => read), day);
  return {
    region: region.id,
    feed: reads.map(({ read }) => read.system.id).join("+"),
    version: reads.map(({ read }) => read.feed.version).join("+"),
    built: reads.map((r) => r.fetchedAt.slice(0, 10)).sort().at(-1) ?? "",
    weekday: ordinary(3),
    saturday: ordinary(6),
    sources: reads.map(({ read, url, fetchedAt }) => ({ system: read.system.id, agency: read.agency, url, version: read.feed.version, ...span(read), fetchedAt })),
  };
}

/** The first `day` (0 Sunday) every feed covers and none has a holiday or an extra service on, so the choice is the feeds' and not today's. */
function ordinaryDay(reads: SystemFeed[], day: number): string {
  const spans = reads.map(span);
  const start = spans.map((s) => s.start).sort().at(-1), end = spans.map((s) => s.end).sort()[0];
  if (!start || !end) return "";
  const special = new Set(reads.flatMap((r) => Object.values(calendarsOf(r)).flatMap((c) => [...c.added, ...c.removed])));
  for (let date = dashed(start); date <= dashed(end); date = shiftDate(date, 1)) {
    const ymd = date.replaceAll("-", "");
    if (new Date(`${date}T12:00:00Z`).getUTCDay() === day && !special.has(ymd)) return ymd;
  }
  return "";
}

/** A system's trips as runs and their starts. Runs go by line, direction and how many stops they have, most first; trips by their start. */
function timesOf(read: SystemFeed): SystemTimetable {
  const runs = new Map<string, TimedPattern>();
  const starting = [...read.trips].sort((a, b) => toMinutes(a.stops[0]!.departs) - toMinutes(b.stops[0]!.departs) || byCode(a.id, b.id));
  for (const { id, line, direction, calendar, label, stops } of starting) {
    const start = stops[0]!.departs;
    const after = (time: string): number => toMinutes(time) - toMinutes(start);
    const departs = stops.map((s) => after(s.departs));
    const arrives = stops.some((s) => s.arrives) ? stops.map((s) => after(s.arrives ?? s.departs)) : undefined;
    const run = { line, direction, stops: stops.map((s) => s.stop), departs, ...(arrives ? { arrives } : {}) };
    const key = JSON.stringify(run);
    const pattern = runs.get(key) ?? { ...run, trips: {} };
    runs.set(key, pattern);
    (pattern.trips[calendar] ??= []).push(label ? [id, start, label] : [id, start]);
  }
  return {
    id: read.system.id,
    timezone: read.system.timezone,
    calendars: calendarsOf(read),
    patterns: [...runs].sort(([a, p], [b, q]) => byCode(p.line, q.line) || p.direction - q.direction || q.stops.length - p.stops.length || byCode(a, b)).map(([, p]) => p),
  };
}

/** Both files as text, a line for each station, line, calendar and run, so a new feed reads as a diff. */
export function regionText({ network, timetable }: RegionFiles): { network: string; timetable: string } {
  const j = (value: unknown): string => JSON.stringify(value);
  const list = (items: unknown[]): string => (items.length ? `[\n${items.map((x) => `    ${j(x)}`).join(",\n")}\n  ]` : "[]");
  const record = (items: Record<string, unknown>): string => `{\n${Object.entries(items).map(([k, v]) => `    ${j(k)}: ${j(v)}`).join(",\n")}\n  }`;
  const systems = (rows: string[]): string => `"systems": [\n${rows.join(",\n")}\n]`;
  return {
    network: `{\n"about": ${j(network.about)},\n${systems(network.systems.map((s) => `  {"id": ${j(s.id)}, "operators": ${j(s.operators)}, "fares": ${j(s.fares)},\n  "lines": ${list(s.lines)},\n  "stations": ${list(s.stations)}}`))},\n"interchanges": ${j(network.interchanges)}\n}\n`,
    timetable: `{\n"about": ${j(timetable.about)},\n${systems(timetable.systems.map((s) => `  {"id": ${j(s.id)}, "timezone": ${j(s.timezone)},\n  "calendars": ${record(s.calendars)},\n  "patterns": ${list(s.patterns)}}`))}\n}\n`,
  };
}

const tripCount = (s: SystemTimetable): number => s.patterns.reduce((n, p) => n + Object.values(p.trips).reduce((m, runs) => m + runs.length, 0), 0);

/** What was built, for whoever ran it: a row for the region, for each system, for each line, and for each station nobody may use. */
export function regionReport({ network, timetable }: RegionFiles): string[] {
  const { about, systems } = network;
  return [
    ...about.sources.map((s) => `region ${about.region}: feed ${s.system} ${s.version || "with no version"}, ${s.start} to ${s.end}`),
    ...systems.flatMap(({ id, lines, stations, fares }, i) => {
      const on = new Set(lines.flatMap((l) => l.stops.map((s) => s.station)));
      const of = (n: number): number => stations.filter((s) => s.platforms?.length === n).length;
      const times = timetable.systems[i]!;
      return [
        `${id}: ${lines.length} lines, ${stations.length} stations (${of(2)} with two platforms, ${of(1)} with one), ${stations.filter((s) => on.has(s.id)).length} of ${stations.length} on a line, ${tripCount(times)} trips, ${Object.keys(times.calendars).length} calendars, fares ${fares.kind}`,
        ...lines.map((l) => `${l.id}: ${l.name}, ${l.stops.length} stations, ${l.directions.filter(Boolean).join(", ")}`),
        ...stations.filter((s) => s.noBoarding).map((s) => `${s.id}: the feed lets nobody board or leave here`),
      ];
    }),
  ];
}

/** What a build changed, in words; nothing when only the time of the fetch moved. */
export function regionChanges(before: RegionFiles | undefined, after: RegionFiles): string[] {
  if (!before) return ["first build"];
  const data = ({ network, timetable }: RegionFiles): string => {
    const about = { ...network.about, built: "", sources: network.about.sources.map((s) => ({ ...s, fetchedAt: "" })) };
    return JSON.stringify([about, { ...network, about: "" }, { ...timetable, about: "" }]);
  };
  if (data(before) === data(after)) return [];
  const ids = (f: RegionFiles, of: "lines" | "stations"): string[] => f.network.systems.flatMap((s) => s[of].map((x) => x.id));
  const moved = (word: string, of: "lines" | "stations"): string[] => {
    const [was, is] = [ids(before, of), ids(after, of)];
    return [...is.filter((id) => !was.includes(id)).map((id) => `${word} added: ${id}`), ...was.filter((id) => !is.includes(id)).map((id) => `${word} removed: ${id}`)];
  };
  const trips = after.timetable.systems.flatMap((s) => {
    const old = before.timetable.systems.find((x) => x.id === s.id);
    const [was, is] = [old ? tripCount(old) : 0, tripCount(s)];
    return was === is ? [] : [`${s.id} trips: ${was} → ${is}`];
  });
  const [was, is] = [before.network.about.version, after.network.about.version];
  const changes = [...(was === is ? [] : [`feed: ${was} → ${is}`]), ...moved("line", "lines"), ...moved("station", "stations"), ...trips];
  return changes.length ? changes : ["times, dates, track or places moved; the counts are the same"];
}
