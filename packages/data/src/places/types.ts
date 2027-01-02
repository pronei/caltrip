/**
 * Places riders type into search, and the stops they map to. The gazetteer is a static file
 * (apps/web/public/places/places.json, or a region's own; built by tools/map/build-places.mjs); nothing here geocodes.
 */

import { systemEntry } from "../core/registry.ts";
import type { SystemId } from "../network/types.ts";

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

/**
 * Who runs a stop, by the registry's id. In the Bay, Caltrain's stations are the answer to "where do I catch the train", and
 * BART and VTA light rail the nearer answer for much of the East Bay and the Santa Clara Valley.
 */
export type Agency = SystemId;

/** How an agency is named in words, wherever its stops are listed: as the registry names it. */
export const agencyLabel = (id: Agency): string => systemEntry(id)?.name ?? id;

/** The names the Bay's search uses. */
export const AGENCY_LABEL = { caltrain: agencyLabel("caltrain"), bart: agencyLabel("bart"), vta: agencyLabel("vta") };

/** A stop any agency serves: a Caltrain station, or one from a region's stops file (`/places/stops.json`, `/sac/places/stops.json`). */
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
  /** Set by `reachOf` on a station that is also another agency's (Millbrae, San José Diridon), labelled in words. */
  also?: { agency: Agency; label: string }[];
}
