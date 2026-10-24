// Typed access to the generated corridor, timetable and connections (tools/map writes the JSON next to this file).
import connectionsJson from "./connections.json";
import corridorJson from "./corridor.json";
import scheduleJson from "./schedule.json";
import type { Connection, LngLat, ScheduledTrip, Station } from "./types";

interface Corridor {
  source: string;
  bbox: [number, number, number, number];
  length: number;
  stations: Station[];
  line: LngLat[];
}
interface Schedule {
  source: string;
  serviceDate: string;
  trips: ScheduledTrip[];
}
interface Connections {
  source: string;
  stations: Record<string, Omit<Connection, "provenance">[]>;
}

export const corridor = corridorJson as unknown as Corridor;
export const schedule = scheduleJson as unknown as Schedule;
const connections = connectionsJson as unknown as Connections;

export const stations = corridor.stations;
const byId = new Map(stations.map((s) => [s.id, s]));

export function station(id: string): Station | undefined {
  return byId.get(id);
}

/** The stations either side of a station along the line. */
export function neighbours(id: string): Station[] {
  const i = stations.findIndex((s) => s.id === id);
  return [stations[i - 1], stations[i + 1]].filter((s): s is Station => Boolean(s));
}

/** Routes stopping within 350 m of the station on the fixture day, from each agency's GTFS. */
export function connectionsAt(id: string): Connection[] {
  return (connections.stations[id] ?? []).map((c) => ({ ...c, provenance: "schedule" as const }));
}

export const CONNECTIONS_SOURCE = connections.source;
