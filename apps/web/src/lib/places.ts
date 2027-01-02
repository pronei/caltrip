/**
 * Place search on Stations, in the browser: a region's gazetteer (`/places/places.json`, tools/map/build-places.mjs) and its
 * stops (`/places/stops.json`: in the Bay, BART's and VTA light rail's, tools/map/build-network.mjs; in a region without a
 * main railway, every station, lib/region-network.ts) are fetched on first use and kept in memory, never bundled; the device's position is asked for only on a click, turned into the nearest stations at once,
 * and never stored or sent anywhere.
 */
import type { LatLon, Place, PlaceKind, Stop } from "@caltrip/data";
import { listWords } from "./system";

type Box = readonly [west: number, south: number, east: number, north: number];
/** What place search reads of its page's region (lib/region.ts › placeSearch). */
export interface PlaceSearch {
  /** The folder its two files are in. */
  files: string;
  box: Box;
  /** What a far place is far from: "the Caltrain line", "SacRT light rail". */
  far: string;
  /** Plan starts and ends at its stations. */
  planner: boolean;
  /** The regions to name to a rider outside this one, this one among them, with their Stations. */
  covered: { said: string; box: Box; href: string }[];
}
const inBox = ({ lat, lon }: LatLon, [west, south, east, north]: Box) => lon >= west && lon <= east && lat >= south && lat <= north;

/** Whether a position is no place for this page to measure from: outside its region, with no station of its own near. */
export const outside = (at: LatLon, far: boolean, { box }: PlaceSearch): boolean => far && !inBox(at, box);
/** The covered region a position is in, if it is in one. */
export const regionOfPoint = (at: LatLon, { covered }: PlaceSearch) => covered.find((r) => inBox(at, r.box));
/** "Caltrip covers the Bay Area and Sacramento." */
export const coverage = ({ covered }: PlaceSearch): string => `Caltrip covers ${listWords(covered.map((r) => r.said))}.`;

/** The matcher and the distance query, loaded with the gazetteer so the page's first script carries neither. */
export type Query = Pick<typeof import("@caltrip/data"), "matchPlaces" | "reachOf" | "groupByReach">;
let query: Promise<Query> | null = null;
let loading: Promise<{ places: Place[]; others: Stop[] } & Query> | null = null;
let stopsLoading: Promise<Stop[]> | null = null;

/** A page is in one region, so each file is loaded once, from the folder its first caller names. */
const BAY = "/places/";

/** The queries alone (for "Near me"). */
export function loadQuery(): Promise<Query> {
  query ??= import("@caltrip/data")
    .then(({ matchPlaces, reachOf, groupByReach }) => ({ matchPlaces, reachOf, groupByReach }))
    .catch((e) => {
      query = null; // forgotten, so the next keystroke or click tries again once the connection is back
      throw e;
    });
  return query;
}

/**
 * A region's stops file. In the Bay search answers with Caltrain alone without it, so any failure resolves to none: a missing file, a
 * body that isn't JSON (an HTML page answering for it), no network. A failure is forgotten, so the next search tries again (#164).
 */
export function loadStops(files = BAY): Promise<Stop[]> {
  stopsLoading ??= fetch(`${files}stops.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`stops.json: HTTP ${r.status}`))))
    .then((d: { stops?: unknown }) => (Array.isArray(d?.stops) ? (d.stops as Stop[]) : Promise.reject(new Error("stops.json: no stops"))))
    .catch(() => {
      stopsLoading = null;
      return [];
    });
  return stopsLoading;
}

/**
 * The gazetteer, the stops file and the queries, fetched once per page. A failure is forgotten, so the next keystroke
 * tries again. `only`: the stops file holds the region's only stations, so it is a failure to have none.
 */
export function loadPlaces(files = BAY, only = false): Promise<{ places: Place[]; others: Stop[] } & Query> {
  loading ??= Promise.all([
    fetch(`${files}places.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`places.json: HTTP ${r.status}`)))),
    loadStops(files),
    loadQuery(),
  ])
    .then(([d, others, q]: [{ places: Place[] }, Stop[], Query]) => {
      if (only && !others.length) throw new Error("stops.json: no stops");
      return { places: d.places, others, ...q };
    })
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

export const KIND: Record<PlaceKind, string> = {
  city: "City", town: "Town", neighbourhood: "Neighbourhood", zip: "ZIP code", airport: "Airport", university: "University",
  college: "College", hospital: "Hospital", stadium: "Stadium", venue: "Venue", museum: "Museum", attraction: "Attraction",
  park: "Park", shopping: "Shopping centre", station: "Station",
};

/** Miles to one decimal under 10, whole miles above: "0.9 mi", "23 mi". */
export function miles(metres: number): string {
  const mi = metres / 1609.344;
  return mi < 0.1 ? "< 0.1 mi" : `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}

/** "0.9–1.1 mi" for a group of places that share a station at different distances; one distance when they agree. */
export function milesRange([lo, hi]: [number, number]): string {
  const a = miles(lo), b = miles(hi);
  return a === b ? a : a.endsWith(" mi") && !a.startsWith("<") ? `${a.slice(0, -3)}–${b}` : `${a} to ${b}`;
}

/** Caltrain stations as stops: only those with trains (Stanford is event-only and has none in the feed). */
export type StationItem = { id: string; name: string; zone: number; lat: number; lon: number; served: boolean };
export const caltrainStops = (stations: StationItem[]): (Stop & StationItem)[] =>
  stations.filter((s) => s.served).map((s) => ({ ...s, agency: "caltrain" as const }));

export type LocateError = "refused" | "unavailable" | "timeout" | "unsupported" | "offline";

/** The device's position, once. Only call it from a click. */
export function locate(): Promise<LatLon> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject("unsupported" satisfies LocateError);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject((e.code === 1 ? "refused" : e.code === 3 ? "timeout" : "unavailable") satisfies LocateError),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

export const LOCATE_COPY: Record<LocateError, string> = {
  refused: "Location is turned off for this site. Allow it in your browser’s settings, or type a place instead.",
  unavailable: "Your device couldn’t tell where you are. Try again in a moment, or type a place instead.",
  timeout: "Finding your location took too long. Try again, or type a place instead.",
  unsupported: "This browser can’t share your location. Type a place instead.",
  offline: "Places need a connection the first time. Try again when you’re back online, or type a station instead.",
};

/**
 * The pair Plan opens on for `?from=` and `?to=` (the Plan links on Stations send one end): both ends when both are
 * stations and differ; a lone end replaces that end of `base` (the rider's saved trip, else the default), and the
 * other end moves over when they would be equal. An unknown id counts as absent. With no usable end it returns `base` itself.
 */
export function planPair(query: URLSearchParams, ids: readonly string[], base: { from: string; to: string }): { from: string; to: string } {
  const pick = (k: string) => { const v = query.get(k); return v && ids.includes(v) ? v : null; };
  const from = pick("from"), to = pick("to");
  if (from && to) return from === to ? base : { from, to };
  if (from) return { from, to: base.to === from ? base.from : base.to };
  if (to) return { from: base.from === to ? base.to : base.from, to };
  return base;
}
