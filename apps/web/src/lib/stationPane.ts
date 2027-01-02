/**
 * What the station pane knows about one station, at build time: each station's own small file
 * (/stations/pane/<system>/<slug>.json), so the page carries no more than the list and no script holds the network.
 * A Caltrain station's page reads its empty-board words and its connection cards from here too, so the two say the same.
 * Server-only, like lib/stationsList.ts; islands import its types and `paneUrl` from stations/paneUrl.ts.
 */
import type { Connection } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import type { SystemId } from "@caltrip/data/network";
import { systemOperators, type PageNetwork } from "../baymap/server";
import { gtfsConnections } from "../map/connections";
import connectionDates from "../map/data/connections.json";
import { distance } from "../map/geo";
import photos from "../stations/photos.json";
import { paneUrl } from "../stations/paneUrl";
import { SCENARIO } from "./mode";
import { PICKER_STATIONS, STATIONS, alsoConnections, connectionsAt } from "./schedule";
import { stationsList, type StationsList } from "./stationsList";
import { regionAt, type SiteRegion } from "./region";
import { closedStations, regionList, regionSchedules } from "./region-network";
import { scheduleSlug } from "./stationSchedule";
import { systemInWords } from "./system";

export { paneUrl };

/** A picture and what its credit needs; `tools/photos` writes them. `page` is its page on Commons. */
export type PanePhoto = { src: string; alt: string; by: string; licence: string; licenceUrl: string; page: string; year?: number };
/** `said` is the line in full ("BART Red line"); `color` a CSS colour. */
export type PaneLine = { label: string; said: string; color: string; ends: string };
/** Another system's station to change to, and its lines; none are named for Caltrain, which is one line. */
export type PaneNear = { id: string; system: SystemId; name: string; lines: string[] };
export type PaneRoute = { abbr: string; name: string; summary: string; href?: string };
export type PaneEmpty = { title: string; body: string };
export type PaneAlso = { label: string; href?: string };
export type PaneFile = {
  id: string; system: SystemId; name: string; href: string; at: [lon: number, lat: number];
  /** The station on its region's Lines view, when a line there lists it. */
  stop?: string;
  /** Where its departures file is (lib/stationSchedule.ts), for a system with a published timetable here. */
  schedule?: string;
  /** Trains call here and no rider can get on or off. */
  closed?: true;
  /** The system's own page of fares, where Caltrip has none for it. */
  fares?: string;
  tags: string[]; lines: PaneLine[]; near: PaneNear[];
  /** Caltrain's alone: the bus and shuttle routes, the minor ones on one line, and the board's words for a direction with no trains. */
  routes?: PaneRoute[]; also?: PaneAlso[]; routesNote?: string; empty?: { nb: PaneEmpty; sb: PaneEmpty };
  photo?: PanePhoto;
};

/** An agency's own fares, for the systems whose stop times Caltrip has without their fares. Each was opened on 2027-01-02. */
const FARES: Partial<Record<SystemId, string>> = { sacrt: "https://www.sacrt.com/fares/" };

/** Each end of the line, and the direction no train leaves it in. */
const END: Record<string, "nb" | "sb"> = { "san-francisco": "nb", gilroy: "sb" };

/** What a Caltrain station's board says for a direction with no trains on it. */
export function emptyBoard(station: { id: string; name: string }, dir: "nb" | "sb"): PaneEmpty {
  const way = dir === "nb" ? "northbound" : "southbound";
  // A station no train calls at (Stanford) says so, in the pickers' words, never "in the next 90 minutes".
  const unserved = PICKER_STATIONS.find((x) => x.id === station.id)?.unserved;
  if (unserved) return { title: "No regular service", body: `No trains stop at ${station.name} in the published timetable. ${unserved.replace("No regular service. ", "")}` };
  if (END[station.id] === dir) return { title: `${station.name} is the end of the line ${way}`, body: "Trains here only leave the other way." };
  return { title: `No ${way} trains in the next 90 minutes`, body: SCENARIO ? "From the published weekday timetable." : "From the published timetable." };
}

/** "Wed Nov 25", from "20261125". */
const inWords = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");

/**
 * A Caltrain station's connections as its page shows them: a card each, the minor ones for one "Also" line, and where
 * they come from. The scenario's carry illustrative next departures; otherwise they are the routes, without times.
 */
export function routeCards(stationId: string): { cards: Connection[]; also: PaneAlso[]; note: string } {
  const all = SCENARIO ? connectionsAt(stationId) : gtfsConnections(stationId);
  // The two service days the cards were read for; absent from an older build.
  const { weekday, saturday } = connectionDates as { weekday?: string; saturday?: string };
  const days = weekday && saturday ? ` on ${inWords(weekday)} and ${inWords(saturday)}` : "";
  return {
    // One agency can have two cards, its daily routes and those that run on weekdays (or weekends) only: the name says which.
    cards: all.filter((c) => !c.minor).map((c) => ({ ...c, name: c.days && c.days !== "daily" ? `${c.name}, ${c.days} only` : c.name })),
    also: alsoConnections(all.filter((c) => c.minor)),
    note: SCENARIO
      ? "Connecting-agency times are illustrative; agencies' own sites have their schedules. Dashed wells stand in for agency marks."
      : `Routes that stop within 350 m of the station${days}, from 511's regional GTFS; their times are on each agency's site. Dashed wells stand in for agency marks.`,
  };
}

/** Stations with trains in the feed: the only honest answers to "nearest station" (Stanford is event-only). */
export const served = new Set(caltrainData.trains.flatMap((t) => t.stops.map((x) => x.stationId)));
const lists = new WeakMap<PageNetwork, StationsList>();
const ROOT = regionAt("/");
/** The list of a region's page, so a station and its lines are named in the pane as in its row. */
export function listOf(net: PageNetwork, region: SiteRegion): StationsList {
  if (!region.main) return regionList(region);
  let list = lists.get(net);
  if (!list) lists.set(net, (list = stationsList(net, STATIONS.map(({ id, name, zone, express }) => ({ id, name, zone, express, served: served.has(id) })))));
  return list;
}

/** The station's file; undefined for an id that isn't a station. */
export function paneFile(net: PageNetwork, id: string, region = ROOT): PaneFile | undefined {
  const list = listOf(net, region), timed = regionSchedules(region).has(id);
  const index = list.stations.findIndex((s) => s.id === id);
  const station = list.stations[index];
  if (!station) return undefined;
  const scheduled = station.system === "caltrain" ? STATIONS.find((s) => s.id === id) : undefined;
  const at = net.stations.find((s) => s.id === id)?.at ?? ([scheduled!.lon, scheduled!.lat] as [number, number]);
  const linesAt = (i: number) => list.lines.filter((l) => l.stops.includes(i));
  const lines = station.system === "caltrain" ? [] : linesAt(index).map(({ label, said, color, ends }): PaneLine => ({ label, said, color, ends }));
  const near = station.change.flatMap((system): PaneNear[] => {
    const [first] = net.stations.filter((s) => s.system === system).sort((a, b) => distance(at, a.at) - distance(at, b.at) || (a.id < b.id ? -1 : 1));
    if (!first) return [];
    const i = list.stations.findIndex((s) => s.id === first.id);
    return [{ id: first.id, system, name: list.stations[i]!.name, lines: system === "caltrain" ? [] : linesAt(i).map((l) => l.label) }];
  });
  const tags = [
    ...(station.zone ? [`Zone ${station.zone}`] : []),
    ...(station.express ? ["Express stop"] : []),
    ...(station.unserved ? ["No regular service"] : []),
    ...(lines.length ? [`${lines.length} line${lines.length === 1 ? "" : "s"}`] : []),
    ...station.change.map((x) => `Change for ${systemInWords(x)}`),
  ];
  const { focus: _, ...photo } = (photos as Record<string, PanePhoto & { focus?: number[] }>)[id] ?? {};
  const file: PaneFile = { id, system: station.system, name: station.name, href: station.href, at, tags, lines, near,
    ...(lines.length && region.has.linesView && { stop: `${region.prefix}/map/lines/?stop=${id}` }),
    ...(timed && { schedule: `${region.files.schedule}${scheduleSlug(id)}.json`, fares: FARES[station.system] }),
    ...(closedStations(region).has(id) && { closed: true as const }),
    ...("src" in photo && { photo }) };
  if (station.system !== "caltrain") return file;
  const { cards, also, note } = routeCards(id);
  // A train or light rail a rider can change to has a button to its own station, so its card would say it twice.
  const operators = systemOperators(), pressed = new Set(near.flatMap((n) => operators[n.system] ?? []));
  const routes = cards.filter((c) => c.kind === "bus" || !c.operator || !pressed.has(c.operator)).map((c): PaneRoute => ({
    abbr: c.abbr ?? c.agency, name: c.name, summary: c.more ? `${c.summary} · +${c.more} more on ${c.agency}` : c.summary, ...(c.href && { href: c.href }),
  }));
  return { ...file, routes, ...(also.length && { also }), routesNote: note, empty: { nb: emptyBoard(station, "nb"), sb: emptyBoard(station, "sb") } };
}
