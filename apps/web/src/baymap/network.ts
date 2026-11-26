// The network's GeoJSON for the map's sources, from /map/network.json: in the lazy chunk, never the first script.
import type { SystemId } from "@caltrip/data/network";
import type { LngLat } from "../map/model";
import type { PageNetwork } from "./server";
import type { SystemsOn } from "./systems";

export type Feature<G, P> = { type: "Feature"; id?: string | number; properties: P; geometry: G };
export type FeatureCollection<G, P> = { type: "FeatureCollection"; features: Feature<G, P>[] };
export type LineString = { type: "LineString"; coordinates: LngLat[] };
export type Point = { type: "Point"; coordinates: LngLat };

export type LineProps = { id: string; system: SystemId; name: string; color: string; offset: number; solo: boolean; side: number };
export type StopProps = { id: string; system: SystemId; name: string };

/**
 * The lines of every system that is on. With several on, one colour per system (the style's token: `color` is
 * empty) and no offsets. With one on, each line takes its own colour and its place side by side with the others,
 * sorted by id, so lines that share track all show.
 */
export function lineFeatures(n: PageNetwork, on: SystemsOn, solo: SystemId | null): FeatureCollection<LineString, LineProps> {
  const lines = n.lines.filter((l) => on[l.system]);
  const mine = solo ? lines.filter((l) => l.system === solo).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) : [];
  const offset = new Map(mine.map((l, i) => [l.id, i - (mine.length - 1) / 2]));
  const ordered = solo ? [...lines.filter((l) => l.system !== solo), ...mine] : lines;
  return {
    type: "FeatureCollection",
    features: ordered.map((l) => {
      const isSolo = l.system === solo;
      return {
        type: "Feature",
        properties: { id: l.id, system: l.system, name: l.name, color: isSolo ? l.color : "", offset: isSolo ? (offset.get(l.id) ?? 0) : 0, solo: isSolo, side: l.side },
        geometry: { type: "LineString", coordinates: l.shape },
      };
    }),
  };
}

/** Other systems' stations, for systems that are on. Caltrain's are the station marks, drawn from the corridor. */
export function stopFeatures(n: PageNetwork, on: SystemsOn): FeatureCollection<Point, StopProps> {
  return {
    type: "FeatureCollection",
    features: n.stations
      .filter((s) => s.system !== "caltrain" && on[s.system])
      .map((s) => ({ type: "Feature", properties: { id: s.id, system: s.system, name: s.name }, geometry: { type: "Point", coordinates: s.at } })),
  };
}
