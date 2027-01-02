/**
 * The Bay Area rail and ferry network a Caltrain rider can change to, built weekly from 511's regional GTFS by
 * tools/map/build-network.mjs into `generated/network.json` and `generated/network-timetables.json`
 * (docs/data/network.md › Network). Never bundled into a page's first script.
 */

import { BUILT_SYSTEMS } from "../core/registry.ts";
import type { LngLat, StationRank } from "../core/types.ts";

export type { LngLat, StationRank };

export type SystemId = (typeof BUILT_SYSTEMS)[number]["id"];

/** Every system, in the order the map lists and draws them. */
export const SYSTEMS: readonly SystemId[] = /* @__PURE__ */ BUILT_SYSTEMS.map((s) => s.id);

/** Systems are named in words, never by a mark. */
export const SYSTEM_NAME = /* @__PURE__ */ Object.fromEntries(/* @__PURE__ */ BUILT_SYSTEMS.map((s) => [s.id, s.name])) as Record<SystemId, string>;

/** Which systems the map shows before a rider chooses: ferries and regional rail start off. */
export const SYSTEM_DEFAULT_ON = /* @__PURE__ */ Object.fromEntries(/* @__PURE__ */ BUILT_SYSTEMS.map((s) => [s.id, s.defaultOn])) as Record<SystemId, boolean>;

export interface NetworkLine {
  /** `"<system>:<slug>"`; Caltrain's one line is `"caltrain"`. */
  id: string;
  name: string;
  /**
   * The agency's own line colour, `"#rrggbb"` in lower case, or `""` where its routes publish none (Capitol Corridor):
   * the map then draws the line in its system's token.
   */
  color: string;
  /** The regional feed's route ids exactly as it writes them, operator prefix included (`"BA:Red-N"`). */
  routeIds: string[];
  /** Simplified, coordinates to 5 decimals. */
  shape: LngLat[];
  /** Length of `shape` in whole metres. */
  lengthM: number;
  /** In travel order; `alongM` never decreases and never passes `lengthM`. */
  stops: { station: string; alongM: number }[];
}

export interface NetworkStation {
  /** `"<system>:<slug>"`; Caltrain's keep the app's ids (`"millbrae"`). */
  id: string;
  name: string;
  lon: number;
  lat: number;
  /**
   * How prominent it is, from the data (tools/map/lib/network.mjs › ranks; docs/data/network.md › Rank): 0 a place to
   * change between systems, a line's first or last stop, or where two of its system's lines part; 1 a Caltrain Express
   * stop, or another system's station on two or more lines or in its system's busiest third by weekday trips; 2 the
   * rest. The map draws and names stations by it as a rider zooms in.
   */
  rank: StationRank;
  /** The regional feed's stop ids (platforms and parent), exactly as it writes them. */
  stopIds: string[];
}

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

export interface NetworkTrip {
  id: string;
  system: SystemId;
  line: string;
  days: ("weekday" | "saturday" | "sunday")[];
  /** `"HH:MM"` on the service day; may pass 24:00. */
  stops: [station: string, time: string][];
}

export interface NetworkTimetables {
  about: Network["about"];
  trips: NetworkTrip[];
}
