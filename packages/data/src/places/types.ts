/**
 * Places riders type into search, and the stops they map to. The gazetteer is a static file
 * (apps/web/public/places/places.json, built by tools/map/build-places.mjs); nothing here geocodes.
 */

/** What a place is. `zip` is a US Census ZIP Code Tabulation Area; the rest are OpenStreetMap features. */
export type PlaceKind =
  | "city" | "town" | "neighbourhood" | "zip"
  | "airport" | "university" | "college" | "hospital" | "stadium" | "venue" | "museum" | "attraction"
  | "park" | "shopping" | "station";

export interface Place {
  name: string;
  kind: PlaceKind;
  lat: number;
  lon: number;
  /** Other names that find it: an airport's IATA code ("SFO"), an English name. */
  alt?: string[];
  /** The nearest town or city of 5,000 people or more, to tell duplicates apart ("near Palo Alto"). */
  city?: string;
}

export interface LatLon {
  lat: number;
  lon: number;
}

/** Who runs a stop. Caltrain's stations are the answer to "where do I catch the train"; BART and VTA light rail are the nearer answer for much of the East Bay and the Santa Clara Valley. */
export type Agency = "caltrain" | "bart" | "vta";

/** How an agency is named in words, wherever its stops are listed. */
export const AGENCY_LABEL: Record<Agency, string> = { caltrain: "Caltrain", bart: "BART", vta: "VTA light rail" };

/** A stop any agency serves: a Caltrain station, or a BART or VTA light-rail station from apps/web/public/places/stops.json. */
export interface Stop extends LatLon {
  id: string;
  name: string;
  agency: Agency;
}

/** Eight-wind compass point, from the place towards the stop. */
export type Compass = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export interface NearStop<S extends Stop = Stop> {
  stop: S;
  /** Straight-line (great-circle) distance in metres. Not a walking or driving distance. */
  metres: number;
  /** Which way the stop lies from the place. */
  direction: Compass;
  /** Set by `reachOf` on a Caltrain station that is also a BART or VTA station (Millbrae, San José Diridon), labelled in words. */
  also?: { agency: Agency; label: string }[];
}
