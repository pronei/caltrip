/**
 * Every system and region Caltrip knows. Pages bundle this file and tools/map imports it under Node's type stripping,
 * so it uses only erasable TypeScript, imports nothing at runtime and holds only the entries and their lookups.
 */
import type { Mode, Region } from "./types.ts";

export interface SystemEntry {
  id: string;
  /** Systems are named in words, never by a mark. */
  name: string;
  mode: Mode;
  /** Whether the map shows it before a rider chooses. */
  defaultOn: boolean;
}

/** The Bay's systems, all built, in the order the map lists and draws them. */
export const BUILT_SYSTEMS = [
  { id: "caltrain", name: "Caltrain", mode: "rail", defaultOn: true },
  { id: "bart", name: "BART", mode: "metro", defaultOn: true },
  { id: "vta", name: "VTA light rail", mode: "tram", defaultOn: true },
  { id: "muni", name: "Muni Metro", mode: "tram", defaultOn: true },
  { id: "ferry", name: "Ferries", mode: "ferry", defaultOn: false },
  { id: "rail", name: "Regional rail", mode: "rail", defaultOn: false },
] as const satisfies readonly SystemEntry[];

/** The systems outside the Bay whose data is in the repo. A region's `built` says where each belongs. */
export const OUTSIDE_SYSTEMS = [
  { id: "sacrt", name: "SacRT light rail", mode: "tram", defaultOn: true },
] as const satisfies readonly SystemEntry[];

/** The systems outside the Bay named ahead of their data: no page draws them yet. */
export const PLANNED_SYSTEMS = [
  { id: "metrolink", name: "Metrolink", mode: "rail", defaultOn: true },
  { id: "trolley", name: "San Diego Trolley", mode: "tram", defaultOn: true },
  { id: "coaster", name: "Coaster", mode: "rail", defaultOn: true },
  { id: "sprinter", name: "Sprinter", mode: "rail", defaultOn: true },
] as const satisfies readonly SystemEntry[];

/**
 * Boxes are west, south, east, north. The Bay's is also the hosted tiles' box. The other three are starting values:
 * the package that first draws each region tunes its box.
 */
export const REGIONS: readonly Region[] = [
  { id: "bay", name: "Bay Area", bbox: [-123.1, 36.9, -121.2, 38.3], systems: ["caltrain", "bart", "vta", "muni", "ferry", "rail"], built: ["caltrain", "bart", "vta", "muni", "ferry", "rail"] },
  { id: "la", name: "Los Angeles", bbox: [-119.4, 33.1, -116.9, 34.8], systems: ["metrolink"], built: [] },
  { id: "sd", name: "San Diego", bbox: [-117.45, 32.5, -116.85, 33.3], systems: ["trolley", "coaster", "sprinter", "metrolink"], built: [] },
  { id: "sac", name: "Sacramento", bbox: [-121.65, 38.4, -121.05, 38.75], systems: ["sacrt"], built: ["sacrt"] },
];

/** A system by id, built or planned. */
export function systemEntry(id: string): SystemEntry | undefined {
  return [...BUILT_SYSTEMS, ...OUTSIDE_SYSTEMS, ...PLANNED_SYSTEMS].find((s) => s.id === id);
}

export function regionById(id: string): Region | undefined {
  return REGIONS.find((r) => r.id === id);
}
