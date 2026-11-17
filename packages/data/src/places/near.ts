import { AGENCY_LABEL, type Agency, type Compass, type LatLon, type NearStop, type Stop } from "./types.ts";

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
/** A BART or VTA station this close to a Caltrain station is the same place (Millbrae, San José Diridon). */
export const SAME_SITE_METRES = 400;

/** One agency's nearest stations to a point. */
export interface Line<O extends Stop = Stop> {
  agency: Agency;
  label: string;
  near: NearStop<O>[];
}

/**
 * What is within reach of a point: its three nearest Caltrain stations first; then, only when it helps, the nearest
 * one or two of BART and of VTA light rail; and whether even the nearest Caltrain station is far.
 */
export interface Reach<S extends Stop = Stop, O extends Stop = Stop> {
  near: NearStop<S>[];
  others: Line<O>[];
  far: boolean;
}

const OTHER_AGENCIES: Agency[] = ["bart", "vta"];

/**
 * Caltrain stays first: its three nearest stations. BART or VTA light rail get a line (their nearest two) when
 * their nearest station is closer than the nearest Caltrain station, or when that one is past FAR_METRES.
 * A BART or VTA station within SAME_SITE_METRES of a listed Caltrain station is that station: it shows as
 * `also` on the Caltrain line and is not listed again.
 */
export function reachOf<S extends Stop, O extends Stop = Stop>(point: LatLon, caltrain: readonly S[], others: readonly O[] = []): Reach<S, O> {
  const near = nearestStops(point, caltrain, 3);
  const sameSite = (o: O) => near.find((n) => haversine(n.stop, o) < SAME_SITE_METRES);
  for (const o of others) {
    const twin = sameSite(o);
    if (twin && !twin.also?.some((a) => a.agency === o.agency)) {
      twin.also = [...(twin.also ?? []), { agency: o.agency, label: AGENCY_LABEL[o.agency] }].sort((a, b) => OTHER_AGENCIES.indexOf(a.agency) - OTHER_AGENCIES.indexOf(b.agency));
    }
  }
  const far = (near[0]?.metres ?? Infinity) > FAR_METRES;
  const lines: Line<O>[] = [];
  for (const agency of OTHER_AGENCIES) {
    const own = nearestStops(point, others.filter((o) => o.agency === agency && !sameSite(o)), 2);
    if (own[0] && (far || own[0].metres < (near[0]?.metres ?? Infinity))) lines.push({ agency, label: AGENCY_LABEL[agency], near: own });
  }
  return { near, others: lines, far };
}

/** Places that would list the same stations in the same order, shown as one card. */
export interface PlaceGroup<P extends LatLon, S extends Stop = Stop, O extends Stop = Stop> {
  places: P[];
  reach: Reach<S, O>;
  /** Per station id, the nearest and the farthest distance in metres over the group's places. */
  metres: Record<string, [number, number]>;
}

/**
 * Groups `places` (best match first) by the stations they would list: a group's position is its best place's,
 * and its places keep their order. "Stanford" and "Stanford University" both reach Palo Alto, California Avenue
 * and Menlo Park, so they share one list.
 */
export function groupByReach<P extends LatLon, S extends Stop, O extends Stop = Stop>(places: readonly P[], reach: (place: P) => Reach<S, O>): PlaceGroup<P, S, O>[] {
  const groups = new Map<string, PlaceGroup<P, S, O>>();
  for (const place of places) {
    const r = reach(place);
    const listed = [...r.near, ...r.others.flatMap((l) => l.near)];
    const key = `${r.far}|${r.near.map((n) => `${n.stop.id}+${n.also?.map((a) => a.agency).join("+") ?? ""}`).join(",")}|${r.others.map((l) => `${l.agency}:${l.near.map((n) => n.stop.id).join(",")}`).join(";")}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { places: [], reach: r, metres: Object.fromEntries(listed.map((n) => [n.stop.id, [Infinity, 0] as [number, number]])) }));
    g.places.push(place);
    for (const n of listed) {
      const m = g.metres[n.stop.id]!;
      m[0] = Math.min(m[0], n.metres);
      m[1] = Math.max(m[1], n.metres);
    }
  }
  return [...groups.values()];
}
