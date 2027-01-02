/**
 * Each region's network for its pages, at build time. Server-only, like baymap/server.ts: it imports whole network files,
 * so only Astro frontmatter and endpoints may import it.
 */
import sac from "@caltrip/data/generated/sac/network.json";
import sacTimes from "@caltrip/data/generated/sac/timetable.json";
import type { RegionNetwork, RegionTimetable } from "@caltrip/data/region";
import type { Stop } from "@caltrip/data";
import type { Network, SystemId } from "@caltrip/data/network";
import { pageNetwork, pageNetworkFrom, type PageNetwork } from "../baymap/server";
import type { ScheduleFile } from "../stations/scheduled";
import { stationSchedules } from "./stationSchedule";
import { endName, stationsList, type StationsList } from "./stationsList";
import type { SiteRegion } from "./region";

/** By region id. The root's is baymap/server.ts's own, from 511's file. */
const FILES: Record<string, RegionNetwork> = { sac: sac as unknown as RegionNetwork };
const TIMETABLES: Record<string, RegionTimetable> = { sac: sacTimes as unknown as RegionTimetable };
const made = new Map<string, PageNetwork>();

export function regionNetwork({ id, systems }: SiteRegion): PageNetwork {
  const file = FILES[id];
  if (!file) return pageNetwork();
  if (!made.has(id)) {
    const net = pageNetworkFrom(file as unknown as Network), drawn = new Set(net.lines.map((l) => l.system));
    made.set(id, { ...net, empty: systems.filter((s) => !drawn.has(s)) });
  }
  return made.get(id)!;
}

/** The feeds a region's files were built from: none for the root, whose files name 511's in their own pages. */
export const regionSources = (region: SiteRegion) => FILES[region.id]?.about.sources ?? [];

/** What each line calls its two ways, by GTFS direction_id, as Stations words an end: "CRC", "Watt/I-80". */
function lineWays(region: SiteRegion): Map<string, [string, string]> {
  const end = (direction: string) => endName(direction.replace(/^to /, ""));
  return new Map(FILES[region.id]?.systems.flatMap((s) => s.lines.map((l) => [l.id, [end(l.directions[0]), end(l.directions[1])]] as const)) ?? []);
}

/** Where each line's trains end, by line id, where the file says so: "Watt/I-80 to CRC". */
export const lineEnds = (region: SiteRegion): Map<string, string> => new Map([...lineWays(region)].map(([id, [there, back]]) => [id, `${back} to ${there}`]));

/** The stations trains call at without letting riders on or off. */
export const closedStations = (region: SiteRegion): Set<string> => new Set(FILES[region.id]?.systems.flatMap((s) => s.stations.filter((x) => x.noBoarding).map((x) => x.id)) ?? []);

/** A station's platforms as its feed names them, each where it is. */
export function stationPlatforms(region: SiteRegion, id: string): { id: string; name: string; at: [lon: number, lat: number] }[] {
  const station = FILES[region.id]?.systems.flatMap((s) => s.stations).find((s) => s.id === id);
  return (station?.platforms ?? []).map(({ id, name, lon, lat }) => ({ id, name, at: [lon ?? station!.lon, lat ?? station!.lat] }));
}

const lists = new Map<string, StationsList>(), schedules = new Map<string, Map<string, ScheduleFile>>();
/** The list of a region without a main railway; the root's has its railway's own stations too (pages/stations). */
export function regionList(region: SiteRegion): StationsList {
  return lists.get(region.id) ?? lists.set(region.id, stationsList(regionNetwork(region), [], region)).get(region.id)!;
}

/** The departures file of each of a region's stations that has one, by station id (lib/stationSchedule.ts). */
export function regionSchedules(region: SiteRegion): Map<string, ScheduleFile> {
  const timetable = TIMETABLES[region.id];
  if (!timetable) return new Map();
  return schedules.get(region.id) ?? schedules.set(region.id, stationSchedules({ timetable, list: regionList(region), ways: lineWays(region), closed: closedStations(region) })).get(region.id)!;
}

/**
 * The stops file of a region without a main railway (`/sac/places/stops.json`): every station trains let riders on or
 * off at, named as the list names it, for place search to measure from. Made from its network file at build time, so a
 * refresh of the one is a refresh of the other; the Bay's is tools/map/build-network.mjs's.
 */
export function regionStops(region: SiteRegion): { about: { sources: { agency: string; version: string }[] }; stops: Stop[] } {
  const closed = closedStations(region);
  const stops = (FILES[region.id]?.systems ?? []).flatMap((s) => s.stations.filter((x) => !closed.has(x.id)).map(({ id, name, lat, lon }) => ({ id, name: endName(name), agency: s.id as SystemId, lat, lon })));
  return { about: { sources: regionSources(region).map(({ agency, version }) => ({ agency, version })) }, stops };
}
