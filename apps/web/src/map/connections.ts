// The Area tier's connection cards. Routes come from each agency's GTFS on 511 (tools/map's connections.json, which
// @caltrip/data does not cover yet); where the fixture scenario has next departures (San Jose Diridon), its
// cards are used instead, and they are illustrative.
import type { Connection } from "@caltrip/data";
import json from "./data/connections.json";

interface GtfsCard {
  agency: string;
  operator: string;
  abbr: string;
  kind: Connection["kind"];
  name: string;
  summary: string;
  routes: string[];
  href?: string;
}

const gtfs = json as unknown as { source: string; stations: Record<string, GtfsCard[]> };

export const CONNECTIONS_SOURCE = gtfs.source;

/** Routes stopping within 350 m of the station on the fixture day, from the regional GTFS. */
export function gtfsConnections(stationId: string): Connection[] {
  return (gtfs.stations[stationId] ?? []).map(({ routes: _routes, ...c }) => ({ ...c, directions: [], provenance: "schedule" as const }));
}

/** The cards for a station: the fixture's where it has them, otherwise the GTFS routes without times. */
export function cardsFor(stationId: string, fixture: Record<string, Connection[]>): Connection[] {
  return fixture[stationId]?.length ? fixture[stationId] : gtfsConnections(stationId);
}
