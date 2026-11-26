// What a Caltrain station is called on the map: its name, the systems it connects to in small type under it, the
// mark that says how well connected it is, and whether its name shows at this zoom. Where a station connects is a
// fact about the station, so none of this follows the system switches.
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import type { MapStation } from "../map/model";
import type { Band } from "./camera";
import type { FeatureCollection, Point } from "./network";

export const SHORT_NAME: Record<SystemId, string> = { caltrain: "Caltrain", bart: "BART", vta: "VTA", muni: "Muni", ferry: "Ferry", rail: "Rail" };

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

export type StationProps = { id: string; name: string; sub: string; rank: 0 | 1 | 2; named: boolean; icon: string };

/** The image a station's mark is drawn from: "st-x-bart" (Express, BART), "st--" (a plain stop). */
export const iconFor = (express: boolean, systems: SystemId[]) => `st-${express ? "x" : ""}-${systems.join("-")}`;

/**
 * Features for the stations layer: rank 0 a place to change, 1 an Express stop, 2 the rest. In the far band only
 * ranks 0 and 1 are named; closer in, every station is.
 */
export function stationFeatures(stations: MapStation[], interchanges: Record<string, SystemId[]>, b: Band): FeatureCollection<Point, StationProps> {
  return {
    type: "FeatureCollection",
    features: stations.map((s) => {
      const systems = interchanges[s.id] ?? [];
      const rank = systems.length ? 0 : s.express ? 1 : 2;
      return {
        type: "Feature",
        id: s.id,
        properties: { id: s.id, name: s.name, sub: connectsTo(systems), rank, named: b !== "far" || rank < 2, icon: iconFor(s.express, systems) },
        geometry: { type: "Point", coordinates: s.at },
      };
    }),
  };
}
