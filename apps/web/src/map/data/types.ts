// The map's view of the data layer. Shapes follow docs/data.md so @caltrip/data can replace this folder when it
// merges: swap the imports, keep the components. Fields marked "map" are extras the map needs to draw without a join.

/** What chips and markers can show (the kit's Service). */
export type Service = "express" | "limited" | "local";
/** docs/data.md Train.service. */
export type TrainService = "express" | "limited" | "local" | "weekend" | "south-county";
export type Direction = "nb" | "sb";
export type Provenance = "schedule" | "live" | "illustrative";
export type LngLat = [number, number];

export interface Station {
  id: string;
  gtfsId: string;
  name: string;
  zone: number;
  lat: number;
  lon: number;
  express: boolean;
  /** map: the point on the line the station is drawn at. */
  at: LngLat;
  /** map: metres along the line from San Francisco. */
  measure: number;
  /** map: the days it has scheduled service. */
  days: "daily" | "weekdays" | "weekends";
}

export interface VehiclePosition {
  train: string;
  lat: number;
  lon: number;
  bearing?: number;
  /** [the station it last left or is standing at, the next station], in travel order. */
  between: [string, string];
  /** 0 at `between[0]`, 1 at `between[1]`. */
  fraction: number;
  asOf: string;
  /** map */
  service: TrainService;
  /** map */
  direction: Direction;
  /** map: standing at `between[0]` with doors open. */
  boarding: boolean;
  /** map */
  provenance: Provenance;
}

/** A trip as the replay reads it: [station index, departs] or [station index, arrives, departs], minutes after midnight. */
export interface ScheduledTrip {
  train: string;
  service: TrainService;
  direction: Direction;
  stops: ([number, number] | [number, number, number])[];
}

export interface Connection {
  agency: string;
  /** map: the LogoWell's stand-in word until the agency supplies a mark. */
  abbr: string;
  name: string;
  kind: "rail" | "lightrail" | "bus";
  summary: string;
  /** map */
  routes: string[];
  directions?: { to: string; times: string[] }[];
  note?: string;
  href?: string;
  provenance: Provenance;
}

export interface Departure {
  train: string;
  service: TrainService;
  /** "18:20", 24-hour; GTFS hours may pass 24. */
  departs: string;
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  status: "scheduled" | "boarding" | "departed" | "cancelled";
  provenance: Provenance;
  /** map */
  direction: Direction;
  /** map: where the train ends. */
  destination: string;
  /** map: whether the track and status are fixture values rather than the timetable's. */
  illustrative?: boolean;
}

/** Trains drawn with the kit's three service colours: weekend and South County trains stop like locals. */
export const chipService = (s: TrainService): Service => (s === "express" || s === "limited" ? s : "local");

export const SERVICE_NAME: Record<TrainService, string> = {
  express: "Express",
  limited: "Limited",
  local: "Local",
  weekend: "Weekend Local",
  "south-county": "South County",
};
