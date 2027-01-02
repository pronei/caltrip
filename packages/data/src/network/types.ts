/**
 * The Bay Area rail and ferry network a Caltrain rider can change to, built weekly from 511's regional GTFS by
 * tools/map/build-network.mjs into `generated/network.json` and `generated/network-timetables.json`
 * (docs/data/network.md › Network). Never bundled into a page's first script.
 */

import { BUILT_SYSTEMS, OUTSIDE_SYSTEMS } from "../core/registry.ts";
import type { Line, LngLat, StationRank, Stop, Trip } from "../core/types.ts";

export type { LngLat, StationRank };

/** The Bay's six. */
export type BaySystemId = (typeof BUILT_SYSTEMS)[number]["id"];

/** Every system with data in the repo, in any region. */
export type SystemId = BaySystemId | (typeof OUTSIDE_SYSTEMS)[number]["id"];

/** The Bay's six, in the order the map lists and draws them. Another region's are its own list (apps/web/src/lib/region.ts). */
export const SYSTEMS: readonly BaySystemId[] = /* @__PURE__ */ BUILT_SYSTEMS.map((s) => s.id);

/** Systems are named in words, never by a mark. */
export const SYSTEM_NAME = /* @__PURE__ */ Object.fromEntries(/* @__PURE__ */ [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS].map((s) => [s.id, s.name])) as Record<SystemId, string>;

/** Which systems the map shows before a rider chooses: ferries and regional rail start off. */
export const SYSTEM_DEFAULT_ON = /* @__PURE__ */ Object.fromEntries(/* @__PURE__ */ [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS].map((s) => [s.id, s.defaultOn])) as Record<SystemId, boolean>;

/**
 * A core line as the network's files write it, its stops naming stations:
 * - `id`: `"<system>:<slug>"`; Caltrain's one line is `"caltrain"`.
 * - `color`: The agency's own line colour, `"#rrggbb"` in lower case, or `""` where its routes publish none (Capitol
 *   Corridor): the map then draws the line in its system's token.
 * - `routeIds`: The regional feed's route ids exactly as it writes them, operator prefix included (`"BA:Red-N"`).
 * - `shape`: Simplified, coordinates to 5 decimals.
 * - `lengthM`: Length of `shape` in whole metres.
 */
export type NetworkLine = Omit<Line, "stops" | "routes" | "directions"> & {
  /** In travel order; `alongM` never decreases and never passes `lengthM`. */
  stops: { station: string; alongM: number }[];
};

/**
 * A core stop as the network's files write it, always ranked:
 * - `id`: `"<system>:<slug>"`; Caltrain's keep the app's ids (`"millbrae"`).
 * - `stopIds`: The regional feed's stop ids (platforms and parent), exactly as it writes them.
 */
export type NetworkStation = Pick<Stop, "id" | "name" | "lon" | "lat" | "stopIds"> & {
  /**
   * How prominent it is, from the data (tools/map/lib/network.mjs › ranks; docs/data/network.md › Rank): 0 a place to
   * change between systems, a line's first or last stop, or where two of its system's lines part; 1 a Caltrain Express
   * stop, or another system's station on two or more lines or in its system's busiest third by weekday trips; 2 the
   * rest. The map draws and names stations by it as a rider zooms in.
   */
  rank: StationRank;
};

export interface NetworkSystem {
  id: SystemId;
  /** 511 operator ids the system is read from. */
  operators: string[];
  lines: NetworkLine[];
  stations: NetworkStation[];
}

export interface Network {
  /** The feed (`"RG"`), its version, when the file was built, and the service dates read ("YYYYMMDD"). */
  about: { feed: string; version: string; built: string; weekday: string; saturday: string };
  systems: NetworkSystem[];
  /** Caltrain station id → systems with a station within 450 m, plus tools/map/interchanges.json. */
  interchanges: Record<string, SystemId[]>;
}

export type NetworkTrip = Pick<Trip, "id" | "line"> & {
  system: SystemId;
  days: ("weekday" | "saturday" | "sunday")[];
  /** `"HH:MM"` on the service day; may pass 24:00. */
  stops: [station: string, time: string][];
};

export interface NetworkTimetables {
  about: Network["about"];
  trips: NetworkTrip[];
}
