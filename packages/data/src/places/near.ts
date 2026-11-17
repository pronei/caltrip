import type { Compass, LatLon, NearStop, Stop } from "./types.ts";

const R = 6371008.8; // mean Earth radius, metres
const rad = Math.PI / 180;
const WINDS: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Great-circle (haversine) distance in metres. */
export function haversine(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from `a` to `b` as one of eight compass points. */
export function compass(a: LatLon, b: LatLon): Compass {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  const deg = (Math.atan2(y, x) / rad + 360) % 360;
  return WINDS[Math.round(deg / 45) % 8]!;
}

/**
 * The `n` stops nearest `point` in a straight line, nearest first. Equal distances keep the order of `stops`.
 * Pass only stops with service: an event-only station is no answer to "where do I catch the train".
 */
export function nearestStops<S extends Stop>(point: LatLon, stops: readonly S[], n = 3): NearStop<S>[] {
  return stops
    .map((stop, i) => ({ stop, metres: haversine(point, stop), direction: compass(point, stop), i }))
    .sort((a, b) => a.metres - b.metres || a.i - b.i)
    .slice(0, n)
    .map(({ stop, metres, direction }) => ({ stop, metres, direction }));
}
