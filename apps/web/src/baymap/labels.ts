// What a station is called on the map and when it shows: Caltrain's name, the systems it connects to in small type
// under it and the mark that says how well connected it is; and, for every system's stations, the zoom from which
// each rank's mark and name are drawn (SHOW_FROM, the one table). Where a station connects is a fact about the
// station, so its mark and words don't follow the system switches; only when it shows does (one system on, below).
import { SYSTEM_NAME, type StationRank, type SystemId } from "@caltrip/data/network";
import type { MapStation } from "../map/model";
import { ZOOM } from "./camera";
import type { FeatureCollection, Point } from "./network";

/** Shown at every zoom the map allows. */
export const ALWAYS = ZOOM.min;

/**
 * From which zoom each rank's marks and names show (WP22's start values; docs/map.md › What shows at each zoom).
 * Rank comes from the network file (tools/map ranks): 0 a place to change, a line's end, or where two lines part;
 * 1 a Caltrain Express stop, or another system's station on two lines or in its busiest third; 2 the rest. Every
 * name shows no earlier than its mark, and zooming in only ever adds (labels.test.ts walks it).
 */
export const SHOW_FROM = {
  caltrain: { mark: [ALWAYS, ALWAYS, 9.5], name: [ALWAYS, 9.5, 11] },
  other: { mark: [9.5, 11, 12], name: [10.6, 12, 13] },
} as const satisfies Record<string, Record<"mark" | "name", readonly [number, number, number]>>;

export type Shows = "mark" | "name";

/** Caltrain's row for Caltrain, and for a system that is the only one on (it is treated as Caltrain is); else the others'. */
export const rowOf = (system: SystemId, solo: SystemId | null) => (system === "caltrain" || system === solo ? SHOW_FROM.caltrain : SHOW_FROM.other);

/** Whether a station of `system` and `rank` shows its mark or name at `zoom`, with `solo` the one system on (or null). */
export function showsAt(what: Shows, system: SystemId, rank: StationRank, zoom: number, solo: SystemId | null): boolean {
  return zoom >= rowOf(system, solo)[what][rank];
}

/** Every zoom at which something starts to show, ascending: the controller pushes the stations again as it crosses one. */
export const THRESHOLDS: number[] = [...new Set(Object.values(SHOW_FROM).flatMap((r) => [...r.mark, ...r.name]))].filter((z) => z > ALWAYS).sort((a, b) => a - b);

/** How many thresholds `zoom` has passed: what's shown changes only when this does. */
export const stageOf = (zoom: number) => THRESHOLDS.filter((z) => zoom >= z).length;

export const SHORT_NAME: Record<SystemId, string> = { caltrain: "Caltrain", bart: "BART", vta: "VTA", muni: "Muni", ferry: "Ferry", rail: "Rail" };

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
