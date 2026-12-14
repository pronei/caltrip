// One system on alone: its lines sit side by side, each in its own colour, so a station's mark sits on the lines that
// stop there instead of on the middle of them all. Each mark is one dot per line, drawn as a very short piece of
// that line with the lines' own line-offset (style.ts › lineOffsetAt), so the map keeps it on its line through every
// zoom, turn and the parting Glide; dots on neighbouring lines touch and read as one bar across them. Only the
// controller imports this (the lazy chunk).
import { pointAt, type Measured } from "./along";
import type { Feature, FeatureCollection, LineString, Point } from "./network";
import type { PageNetwork, PageStation } from "./server";
import { offsetPoint } from "./trainLayers";
import { NEAR_SIDE_PX, SOLO_GAP_PX } from "./style";
import type { StationRank, SystemId } from "@caltrip/data/network";
import type { LngLat } from "../map/model";

/** A station's dot on one of its lines: where the line is there, which way it runs, and the line's place across the set. */
export interface SoloDot {
  line: string;
  at: LngLat;
  bearing: number;
  offset: number;
  side: number;
}
export interface SoloStop {
  id: string;
  system: SystemId;
  rank: StationRank;
  dots: SoloDot[];
}
export type SoloDotProps = { id: string; system: SystemId; line: string; rank: StationRank; offset: number; side: number };

/** How far a mark's name sits from a single dot, in ems (the stops' names layer's usual distance). */
export const NAME_PAD_EM = 0.7;
const NAME_PX = 11;

/**
 * Every station of `system` with the dots it is drawn as when the system is on alone: one per line that stops there
 * (PageStation.on), at that line's own point for the stop, with the line's offset and side as lineFeatures gives
 * them. A line calling twice at a station (a loop) keeps its first call. A station on no line has no dots.
 */
export function soloStops(n: PageNetwork, system: SystemId, measured: Map<string, Measured>, placeOf: (line: string) => { offset: number; side: number } | undefined): SoloStop[] {
  const out: SoloStop[] = [];
  for (const s of n.stations as (PageStation & { on?: PageStation["on"] })[]) {
    if (s.system !== system) continue;
    const dots: SoloDot[] = [];
    for (const [i, alongM] of s.on ?? []) {
      const line = n.lines[i];
      const m = line && measured.get(line.id), place = line && placeOf(line.id);
      if (!line || !m || !place || dots.some((d) => d.line === line.id)) continue;
      const p = pointAt(m, alongM);
      dots.push({ line: line.id, at: p.at, bearing: p.bearing, offset: place.offset, side: place.side });
    }
    out.push({ id: s.id, system, rank: s.rank ?? 2, dots });
  }
  return out;
}

// Lines switched off one by one (lineSwitch.ts › Drawn, WP32), for the map's sources. Only the controller loads this
// module, so these filters stay out of every map page's first script (network.ts, which builds the features, is in it).

/** The lines drawn: a line switched off on its own isn't, nor its name; the others keep their places (their slots). */
export function drawnLineFeatures<P extends { id: string }>(fc: FeatureCollection<LineString, P>, off: ReadonlySet<string>): FeatureCollection<LineString, P> {
  return off.size ? { ...fc, features: fc.features.filter((f) => !off.has(f.properties.id)) } : fc;
}

/** The stations drawn: one only lines switched off serve isn't, nor its name; one on no line at all still is. */
export function drawnStopFeatures<P extends { id: string }>(fc: FeatureCollection<Point, P>, n: PageNetwork, off: ReadonlySet<string>): FeatureCollection<Point, P> {
  if (!off.size) return fc;
  const gone = new Set(n.stations.filter((s) => s.on?.length && s.on.every(([i]) => off.has(n.lines[i]?.id ?? ""))).map((s) => s.id));
  return { ...fc, features: fc.features.filter((f) => !gone.has(f.properties.id)) };
}

/**
 * The marks as drawn with some lines switched off: each station keeps only its dots on lines still drawn, and a
 * station left with none has no mark (drawnStopFeatures leaves its name out too).
 */
export function withoutLines(stops: SoloStop[], off: ReadonlySet<string>): SoloStop[] {
  if (!off.size) return stops;
  return stops.flatMap((s) => {
    const dots = s.dots.filter((d) => !off.has(d.line));
    return dots.length === s.dots.length ? [s] : dots.length ? [{ ...s, dots }] : [];
  });
}

/** `at` moved `metres` on along `bearing`. */
const ahead = (at: LngLat, bearing: number, metres: number): LngLat => offsetPoint(at, bearing - 90, metres);

/**
 * The dots of the stations `shows` lets through, each a piece of its line `lengthM` long: about a pixel, so with
 * round caps it is a dot, and long enough that a tile's grid still keeps its direction (the controller sizes it for
 * the zoom and pushes again each half level).
 */
export function soloDotFeatures(stops: SoloStop[], shows: (rank: StationRank) => boolean, lengthM: number): FeatureCollection<LineString, SoloDotProps> {
  const features: Feature<LineString, SoloDotProps>[] = [];
  for (const s of stops) {
    if (!shows(s.rank)) continue;
    for (const d of s.dots) {
      features.push({
        type: "Feature",
        properties: { id: s.id, system: s.system, line: d.line, rank: s.rank, offset: d.offset, side: d.side },
        geometry: { type: "LineString", coordinates: [ahead(d.at, d.bearing, -lengthM / 2), ahead(d.at, d.bearing, lengthM / 2)] },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** Where a dot is drawn at this zoom: its line's point, moved the line's offset to the right of its direction. */
export function dotAt(d: SoloDot, near: boolean, metersPerPx: number): LngLat {
  return offsetPoint(d.at, d.bearing, (d.offset * SOLO_GAP_PX + (near ? d.side * NEAR_SIDE_PX : 0)) * metersPerPx);
}

/**
 * Where a station's name hangs from: the middle of its dots as they are drawn at this zoom, and far enough out (in
 * ems) to clear the furthest of them. Undefined for a station with no dots: its name stays on its own point.
 */
export function namePlace(s: SoloStop, near: boolean, metersPerPx: number): { at: LngLat; pad: number } | undefined {
  if (!s.dots.length) return undefined;
  const at = s.dots.map((d) => dotAt(d, near, metersPerPx));
  const mid: LngLat = [at.reduce((x, p) => x + p[0], 0) / at.length, at.reduce((y, p) => y + p[1], 0) / at.length];
  const k = Math.cos((mid[1] * Math.PI) / 180);
  const reachPx = Math.max(...at.map((p) => Math.hypot((p[0] - mid[0]) * k, p[1] - mid[1]) * 111_195)) / metersPerPx;
  return { at: mid, pad: Math.round((NAME_PAD_EM + reachPx / NAME_PX) * 100) / 100 };
}
