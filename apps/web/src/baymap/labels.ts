// What a station is called on the map and when it shows: Caltrain's name, the systems it connects to in small type
// under it and the mark that says how well connected it is; and, for every system's stations, the zoom from which
// each rank's mark and name are drawn (SHOW_FROM, the one table). Where a station connects is a fact about the
// station, so its mark and words don't follow the system switches; only when it shows does (one system on, below).
import { SYSTEM_NAME, type StationRank, type SystemId } from "@caltrip/data/network";
import { metersPerPixel } from "../map/geo";
import type { MapStation } from "../map/model";
import { ZOOM } from "./camera";
import type { FeatureCollection, Point } from "./network";

/** Shown at every zoom the map allows. */
export const ALWAYS = ZOOM.min;

/**
 * From which zoom each rank's marks and names show (WP22's start values; docs/map/systems.md › What shows at each zoom).
 * Rank comes from the network file (tools/map ranks): 0 a place to change, a line's end, or where two lines part;
 * 1 a Caltrain Express stop, or another system's station on two lines or in its busiest third; 2 the rest. Every
 * name shows no earlier than its mark, and zooming in only ever adds (labels.test.ts walks it).
 */
export const SHOW_FROM = {
  caltrain: { mark: [ALWAYS, ALWAYS, 9.5], name: [ALWAYS, 9.5, 11] },
  other: { mark: [9.5, 11, 12], name: [10.6, 12, 13] },
} as const satisfies Record<string, Record<"mark" | "name", readonly [number, number, number]>>;

export type Shows = "mark" | "name";
/** From which zoom each rank's mark and name show. */
export type Row = Record<Shows, readonly [number, number, number]>;

/**
 * With one system on alone (not Caltrain), its stations show by how far apart its stops are on the screen: a rank's
 * marks and names from the zoom at which the system's usual distance between stops (the network file's `spacing`) is
 * this many pixels. Rank 0, the places to change, line ends and where lines part, always. So Muni alone opens on
 * its places to change and fills in a zoom step at a time, while BART, its stations kilometres apart, shows nearly
 * all of them at once (docs/map/systems.md › Stations by rank).
 */
export const SOLO_SPACING_PX = { mark: [0, 24, 40], name: [0, 40, 80] } as const satisfies Row;
/** The Bay's latitude, for turning a distance on the ground into pixels at a zoom. */
const BAY_LAT = 37.6;
/** No rank waits for a closer zoom than this, however tightly a system's stops are packed. */
const SOLO_LATEST = { mark: 13, name: 14 } as const;

/** The solo system's row from its stop spacing in metres, each zoom rounded to a tenth. */
export function soloRow(spacingM: number): Row {
  const from = (what: Shows, px: number) => {
    if (!px) return ALWAYS;
    const zoom = Math.log2((metersPerPixel(BAY_LAT, 0) * px) / spacingM);
    return Math.min(SOLO_LATEST[what], Math.max(ALWAYS, Math.round(zoom * 10) / 10));
  };
  const row = (what: Shows) => SOLO_SPACING_PX[what].map((px) => from(what, px)) as unknown as Row[Shows];
  return { mark: row("mark"), name: row("name") };
}

/**
 * Caltrain's row for Caltrain; for another system that is the only one on, the row its stop spacing gives (`solo`,
 * from soloRow), or Caltrain's where the network file has no spacing (a device's copy from before it did); else the others'.
 */
export const rowOf = (system: SystemId, solo: SystemId | null, soloShows?: Row): Row =>
  system === "caltrain" ? SHOW_FROM.caltrain : system === solo ? (soloShows ?? SHOW_FROM.caltrain) : SHOW_FROM.other;

/** Whether a station of `system` and `rank` shows its mark or name at `zoom`, with `solo` the one system on (or null) and its row. */
export function showsAt(what: Shows, system: SystemId, rank: StationRank, zoom: number, solo: SystemId | null, soloShows?: Row): boolean {
  return zoom >= rowOf(system, solo, soloShows)[what][rank];
}

/** Every zoom at which something starts to show, ascending: the controller pushes the stations again as it crosses one. */
export const THRESHOLDS: number[] = [...new Set(Object.values(SHOW_FROM).flatMap((r) => [...r.mark, ...r.name]))].filter((z) => z > ALWAYS).sort((a, b) => a - b);

/** How many thresholds `zoom` has passed (the table's, and a solo system's row's): what's shown changes only when this does. */
export const stageOf = (zoom: number, soloShows?: Row) =>
  THRESHOLDS.filter((z) => zoom >= z).length + (soloShows ? [...soloShows.mark, ...soloShows.name].filter((z) => z > ALWAYS && zoom >= z).length : 0);

export const SHORT_NAME: Record<SystemId, string> = { caltrain: "Caltrain", bart: "BART", vta: "VTA", muni: "Muni", ferry: "Ferry", rail: "Rail", sacrt: "SacRT" };

/** "ACE and Capitol Corridor" are the regional rail at Caltrain's stations (Santa Clara, San Jose Diridon). */
const changeName = (id: SystemId) => (id === "rail" ? "ACE and Capitol Corridor" : SYSTEM_NAME[id]);

/** "Change for VTA light rail, ACE and Capitol Corridor": the systems in full, as the Stations list and the Area's header say it. */
export const changeFor = (systems: SystemId[]): string => `Change for ${systems.map(changeName).join(", ")}`;

/** "BART", "Muni · Ferry": the systems a station connects to, for the small line under its name. */
export function connectsTo(systems: SystemId[]): string {
  return systems.map((id) => SHORT_NAME[id]).join(" · ");
}

/** A system's name inside a sentence: "BART", "VTA light rail", "ferries", "regional rail". */
const inSentence = (id: SystemId) => (id === "ferry" || id === "rail" ? SYSTEM_NAME[id].toLowerCase() : SYSTEM_NAME[id]);
const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** Hidden text for the mark: "Millbrae, Express stop, connects to BART". */
export function stationSaid(s: MapStation, systems: SystemId[]): string {
  return [s.name, s.express ? "Express stop" : "", systems.length ? `connects to ${listed(systems.map(inSentence))}` : ""].filter(Boolean).join(", ");
}

export type StationProps = { id: string; name: string; sub: string; rank: StationRank; named: boolean; icon: string };

/** The image a station's mark is drawn from: "st-x-bart" (Express, BART), "st--" (a plain stop). */
export const iconFor = (express: boolean, systems: SystemId[]) => `st-${express ? "x" : ""}-${systems.join("-")}`;

/**
 * Caltrain's rank where the network file has none (a device's copy from before WP22): a place to change, then an
 * Express stop, then the rest, as the map ranked them before.
 */
const fallbackRank = (s: MapStation, systems: SystemId[]): StationRank => (systems.length ? 0 : s.express ? 1 : 2);

/**
 * Features for the stations layer: the Caltrain stations whose mark shows at `zoom`, each `named` where its name
 * does. `rankOf` is the network file's rank by station id.
 */
export function stationFeatures(stations: MapStation[], interchanges: Record<string, SystemId[]>, rankOf: (id: string) => StationRank | undefined, zoom: number): FeatureCollection<Point, StationProps> {
  const features: FeatureCollection<Point, StationProps>["features"] = [];
  for (const s of stations) {
    const systems = interchanges[s.id] ?? [];
    const rank = rankOf(s.id) ?? fallbackRank(s, systems);
    if (!showsAt("mark", "caltrain", rank, zoom, null)) continue;
    features.push({
      type: "Feature",
      id: s.id,
      properties: { id: s.id, name: s.name, sub: connectsTo(systems), rank, named: showsAt("name", "caltrain", rank, zoom, null), icon: iconFor(s.express, systems) },
      geometry: { type: "Point", coordinates: s.at },
    });
  }
  return { type: "FeatureCollection", features };
}
