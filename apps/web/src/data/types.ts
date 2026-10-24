// Stand-in for @caltrip/data's types (docs/data.md). Swap for `export * from "@caltrip/data"` when the data thread merges.

export type HHMM = string; // "18:20", 24-hour, Pacific
export type Provenance = "schedule" | "live" | "illustrative";
export type Service = "express" | "limited" | "local" | "weekend" | "south-county";
export type Direction = "nb" | "sb";

export interface ElevatorStatus { name: string; working: boolean; provenance: Provenance }

export interface Station {
  id: string;
  name: string;
  short: string;
  zone: number;
  facilities: { elevators?: ElevatorStatus[]; bikeRacks?: boolean; parking?: "parkmobile" | "none" };
}

export interface Train {
  number: string;
  service: Service;
  direction: Direction;
  stops: { stationId: string; departs: HHMM; arrives?: HHMM }[];
}

export interface Departure {
  train: string;
  service: Service;
  departs: HHMM;
  arrives?: HHMM;
  /** Where the train is headed (station id); the screens print its name. */
  to?: string;
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  status: "scheduled" | "boarding" | "departed" | "cancelled";
  provenance: Provenance;
}

export interface Alert {
  id: string;
  severity: "minor" | "major" | "planned" | "info";
  title: string;
  body: string;
  affects: { stationIds: string[]; trainNumbers: string[]; routeIds: string[] };
  impact?: string;
  startsAt: string;
  endsAt?: string;
  provenance: Provenance;
}

export interface Connection {
  agency: string;
  /** Abbreviation for the dashed logo well (VTA, ACE, CAP COR). Never a real mark. */
  abbr: string;
  name: string;
  kind: "rail" | "lightrail" | "bus";
  summary: string;
  directions: { to: string; times: HHMM[] }[];
  fareNote?: string;
  href?: string;
  provenance: Provenance;
}

export interface Fare { cents: number; zones: number; planned?: { cents: number; from: string } }
