// The Caltrain line as the map draws it: the stations in order along it and the measured line itself. Built once
// per page from the stations the server sends (MapPage.astro) and the line in corridor.json, then handed to
// everything that places things on the line: tiers, the controller, the vehicle animator, the sentences.
import line from "./data/corridor.json";
import { measureLine, type MeasuredLine } from "./geo";
import type { LngLat, MapStation } from "./model";

export interface Corridor {
  /** North to south: San Francisco first, Gilroy last. */
  stations: MapStation[];
  line: MeasuredLine;
  station(id: string): MapStation | undefined;
  /** The stations either side of a station along the line. */
  neighbours(id: string): MapStation[];
  /** Metres from San Francisco along the line for a position between two stations. */
  measureOf(p: { between: [string, string]; fraction: number }): number;
}

/** The drawn line: tools/map output (Caltrain GTFS shapes stitched San Francisco → Gilroy). */
export const LINE = line.line as LngLat[];

export function createCorridor(stations: MapStation[], coords: LngLat[] = LINE): Corridor {
  const byId = new Map(stations.map((s) => [s.id, s]));
  const measured = measureLine(coords);
  return {
    stations,
    line: measured,
    station: (id) => byId.get(id),
    neighbours(id) {
      const i = stations.findIndex((s) => s.id === id);
      return i < 0 ? [] : [stations[i - 1], stations[i + 1]].filter((s): s is MapStation => Boolean(s));
    },
    measureOf({ between, fraction }) {
      const a = byId.get(between[0])?.measure ?? 0;
      const b = byId.get(between[1])?.measure ?? a;
      return a + (b - a) * fraction;
    },
  };
}
