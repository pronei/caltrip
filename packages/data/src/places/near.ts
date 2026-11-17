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

/** Past this, the nearest Caltrain station is a long way off: 5 miles in a straight line. */
export const FAR_METRES = 5 * 1609.344;

/** What is within reach of a point: its nearest stations, and whether even the nearest is far. */
export interface Reach<S extends Stop = Stop> {
  near: NearStop<S>[];
  far: boolean;
}

/** The three nearest of `stops` to `point`, and whether the nearest is past FAR_METRES. */
export function reachOf<S extends Stop>(point: LatLon, stops: readonly S[]): Reach<S> {
  const near = nearestStops(point, stops, 3);
  return { near, far: (near[0]?.metres ?? Infinity) > FAR_METRES };
}

/** Places that would list the same stations in the same order, shown as one card. */
export interface PlaceGroup<P extends LatLon, S extends Stop = Stop> {
  places: P[];
  reach: Reach<S>;
  /** Per station id, the nearest and the farthest distance in metres over the group's places. */
  metres: Record<string, [number, number]>;
}

/**
 * Groups `places` (best match first) by the stations they would list: a group's position is its best place's,
 * and its places keep their order. "Stanford" and "Stanford University" both reach Palo Alto, California Avenue
 * and Menlo Park, so they share one list.
 */
export function groupByReach<P extends LatLon, S extends Stop>(places: readonly P[], reach: (place: P) => Reach<S>): PlaceGroup<P, S>[] {
  const groups = new Map<string, PlaceGroup<P, S>>();
  for (const place of places) {
    const r = reach(place);
    const key = `${r.far}|${r.near.map((n) => n.stop.id).join(",")}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { places: [], reach: r, metres: Object.fromEntries(r.near.map((n) => [n.stop.id, [Infinity, 0] as [number, number]])) }));
    g.places.push(place);
    for (const n of r.near) {
      const m = g.metres[n.stop.id]!;
      m[0] = Math.min(m[0], n.metres);
      m[1] = Math.max(m[1], n.metres);
    }
  }
  return [...groups.values()];
}
