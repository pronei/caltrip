/**
 * Shared types for everything the screens show. Every object that reaches a
 * screen carries `provenance`; components print it through `Provenance`.
 */

/** Where a value came from. `illustrative` values are prototype stand-ins and must be labelled. */
export type Provenance = "schedule" | "live" | "illustrative";

/**
 * A clock time on the service day, "HH:MM" in 24-hour form ("18:20").
 * GTFS times past midnight keep counting ("24:38" is 12:38 AM the next day) so
 * a day's trains sort correctly; use `toWallClock` before display.
 */
export type HHMM = string;

export type Service = "express" | "limited" | "local" | "weekend" | "south-county";
export type Direction = "nb" | "sb";

export interface ElevatorStatus {
  id: string;
  name: string;
  status: "in-service" | "out-of-service";
  since?: string;
  provenance: Provenance;
}

export interface Station {
  /** URL-safe slug, e.g. "san-francisco", "sj-diridon". */
  id: string;
  name: string;
  /** Compact label for chips, maps and tight tables. */
  short: string;
  /** Fare zone, 1–6. */
  zone: number;
  lat: number;
  lon: number;
  /** Served by at least one Express train in the published schedule. */
  express: boolean;
  facilities: {
    elevators?: ElevatorStatus[];
    bikeRacks?: boolean;
    parking?: "parkmobile" | "none";
  };
  provenance: Provenance;
}

export interface TrainStop {
  stationId: string;
  departs: HHMM;
  /** Present only when it differs from `departs`. */
  arrives?: HHMM;
}

export interface Train {
  number: number;
  service: Service;
  direction: Direction;
  stops: TrainStop[];
}

export type DepartureStatus = "scheduled" | "boarding" | "departed" | "cancelled";

export interface Departure {
  train: number;
  service: Service;
  /** Published departure from the origin. Always the scheduled time; lateness is `delayMinutes`. */
  departs: HHMM;
  /** Published arrival at the destination, when the query has one. */
  arrives?: HHMM;
  /** Minutes late from real-time data. `0` means confirmed on time; absent means unknown. */
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  status: DepartureStatus;
  /**
   * Source of the row's real-time layer (delay, track, status). `schedule` means
   * there is none and the row is the published timetable only. Times themselves
   * always come from the published schedule.
   */
  provenance: Provenance;
}

export type AlertSeverity = "minor" | "major" | "planned" | "info";

export interface Alert {
  id: string;
  severity: AlertSeverity;
  title: string;
  body: string;
  affects: { stationIds: string[]; trainNumbers: number[]; routeIds: string[] };
  /** What it means for the rider, e.g. "Your fare goes from $8.50 to $9.00 on Jan 1". */
  impact?: string;
  /** ISO 8601 with offset. */
  startsAt: string;
  endsAt?: string;
  provenance: Provenance;
}

export interface Connection {
  agency: string;
  /**
   * 511's operator id for the agency ("BA", "SC"), the key a card is matched to its system by (`systems[].operators`
   * in the network file); `agency` is only its name. Absent for an agency 511 doesn't carry.
   */
  operator?: string;
  /** Abbreviation for the dashed logo well ("VTA", "CAP COR"). Never a real mark. */
  abbr?: string;
  name: string;
  kind: "rail" | "lightrail" | "bus";
  summary: string;
  directions: { to: string; times: HHMM[] }[];
  fareNote?: string;
  href?: string;
  /** A minor connection: named on the station's one "Also" line instead of getting a card. */
  minor?: boolean;
  /** The days its routes serve the station, from the regional GTFS on a current weekday and Saturday. */
  days?: "daily" | "weekdays" | "weekends";
  /** Bus routes beyond the six named on the card; the agency's site (`href`) has them. */
  more?: number;
  provenance: Provenance;
}

export interface VehiclePosition {
  train: number;
  lat: number;
  lon: number;
  bearing?: number;
  /** The two stations the train is between, in travel order; equal when it is at a station. */
  between: [string, string];
  /** 0 at `between[0]`, 1 at `between[1]`. */
  fraction: number;
  /** ISO 8601 with offset: when the train was there (a fix's own timestamp; for an estimate, the stop times' copy). */
  asOf: string;
  provenance: Provenance;
  /**
   * Set when the position is not a reported fix. `"stop-times"`: `services/live` placed the train from 511's expected
   * stop times because 511's reported position contradicted them (#122); `provenance` still says where the times came
   * from. Absent for 511's own position and for the timetable's estimates (`provenance: "schedule"`).
   */
  estimated?: "stop-times";
}

export interface Fare {
  /** Adult Clipper fare in US dollars. */
  amount: number;
  currency: "USD";
  zones: number;
  provenance: Provenance;
}

/** The compact per-operator schedule written by `pnpm gtfs` to `generated/<operator>.json`. */
export interface ScheduleData {
  operator: string;
  agency: string;
  timezone: string;
  feed: { version: string; start: string; end: string; publisher: string; fetchedAt: string };
  /** North to south. */
  stations: ScheduleStation[];
  routes: { id: string; service: Service; color: string; textColor: string }[];
  calendars: Record<string, ScheduleCalendar>;
  trains: ScheduleTrain[];
  /** Simplified line geometry, [lon, lat] pairs, keyed by GTFS shape_id. */
  shapes: Record<string, [number, number][]>;
  /** Adult fare by zone pair, "from-to" → dollars. */
  fares: Record<string, number>;
  /** Reduced fares by rider category name, "from-to" → dollars. */
  reducedFares: Record<string, Record<string, number>>;
}

export interface ScheduleStation extends Omit<Station, "provenance" | "facilities"> {
  gtfsId: string;
  /** Platform stop_ids by direction; GTFS-Realtime refers to these. */
  platforms: Partial<Record<Direction, string>>;
  /** Elevators listed in the feed. Their status is live data and is not part of the schedule. */
  elevators?: { id: string; name: string }[];
}

export interface ScheduleCalendar {
  /** Monday first, like calendar.txt. */
  days: [boolean, boolean, boolean, boolean, boolean, boolean, boolean];
  start: string;
  end: string;
  added: string[];
  removed: string[];
  description?: string;
}

export interface ScheduleTrain extends Train {
  tripId: string;
  routeId: string;
  calendarId: string;
  shapeId?: string;
}

/** Real-time state for one stop of one train, in station terms. */
export interface StopRealtime {
  stationId: string;
  /** Minutes late at this stop; `0` is confirmed on time. Later stops inherit it until the next update. */
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  /** The train is at the platform with doors open. */
  boarding?: boolean;
  /** The train will not stop here. */
  skipped?: boolean;
}

export interface TripRealtime {
  train: number;
  cancelled?: boolean;
  stops: StopRealtime[];
}

/**
 * Everything real-time at one moment, normalised to stations and train numbers.
 * Produced by the 511 client (`live`) or the fixture replay (`illustrative`).
 */
export interface RealtimeSnapshot {
  /** ISO 8601 with offset. */
  asOf: string;
  provenance: Exclude<Provenance, "schedule">;
  /** The service date the trips belong to, "2026-10-22". */
  serviceDate: string;
  trips: TripRealtime[];
  vehicles: VehiclePosition[];
  alerts: Alert[];
}

/** The rider's one saved trip, resolved to a train: the Now screen hero. */
export interface SavedTrip {
  from: string;
  to: string;
  departure: Departure;
  /** Stops after `from` up to and including `to`. */
  stops: TrainStop[];
  fare: Fare;
}

/** A published fare change and what it means for one trip. */
export interface FareChange {
  /** "2027-01-01" */
  effective: string;
  rule: string;
  from: string;
  to: string;
  before: number;
  after: number;
  provenance: Provenance;
}
