/**
 * The payloads `services/live` serves (services/live/README.md › Payloads), in
 * the package's own terms: train numbers are numbers, as everywhere else in
 * @caltrip/data. Browser-safe: types and pure functions only.
 */
import type { SystemId } from "../network/types.ts";
import type { Alert, Departure, DepartureStatus, Direction, Provenance, Service, VehiclePosition } from "../types.ts";

/**
 * On every payload. `source` is where the real-time layer came from: 511,
 * the service replaying a recording (real polls, not about now), or this
 * package's fixture scenario when the service can't be reached.
 */
export interface LiveHeader {
  /** ISO 8601. The oldest feed's publish time; `null` before any feed has arrived. */
  asOf: string | null;
  stale: boolean;
  source: "511" | "replay" | "fixture";
}

export interface LiveDeparture extends Departure {
  direction: Direction;
  /** The train's terminus. Absent in the fixture fallback. */
  destination?: string;
  /** ISO 8601 with offset: `departs` on its service day. */
  scheduledAt: string;
  /** Present when 511 said something about the train. */
  expectedAt?: string;
  /** 511's own expected arrival here, as it sent it: never the timetable's or a carried delay. Absent at the first stop. */
  arrivesAt?: string;
  /** 511's own expected departure here, as it sent it. */
  leavesAt?: string;
}

/** An elevator an alert names as its stop (511's accessibility alerts): "SMT-01-NB", San Mateo, "San Mateo Northbound". */
export interface AlertElevator {
  id: string;
  stationId: string;
  /** The GTFS name: the station and which elevator. */
  name: string;
}

export interface LiveAlert extends Omit<Alert, "affects"> {
  affects: Alert["affects"] & { agencyWide?: boolean; elevators?: AlertElevator[] };
  effect?: string;
  href?: string;
}

export interface LiveVehicle extends VehiclePosition {
  service?: Service;
  direction?: Direction;
}

/**
 * The alerts part of a station or trip view (#158). The header follows trip updates, but the alerts come from 511's
 * service-alerts feed (polled every 5 min), whose last good copy can be much older: when it was published and whether
 * that feed is stale. Both absent from a service older than these fields: then the alerts' age is unknown, which is
 * not the same as current or stale.
 */
export interface AlertsFreshness {
  /** ISO 8601: the service-alerts copy's publish time; `null` before it has arrived. */
  alertsAsOf?: string | null;
  alertsStale?: boolean;
}

export interface StationView extends LiveHeader, AlertsFreshness {
  station: string;
  /** 45 minutes back to 4 hours ahead, by `scheduledAt` then train. */
  departures: LiveDeparture[];
  alerts: LiveAlert[];
}

export interface TripStopView {
  stationId: string;
  departs: string;
  arrives?: string;
  scheduledAt: string;
  expectedAt?: string;
  delayMinutes?: number;
  status: "upcoming" | "departed" | "skipped" | "cancelled";
  provenance: Provenance;
}

export interface TripView extends LiveHeader, AlertsFreshness {
  train: number;
  service: Service;
  direction: Direction;
  /** "2026-10-22": the run shown. */
  serviceDate?: string;
  runsToday: boolean;
  status: "scheduled" | "running" | "finished" | "cancelled" | "not-running";
  stops: TripStopView[];
  position: LiveVehicle | null;
  alerts: LiveAlert[];
}

export interface VehiclesView extends LiveHeader {
  /** Every train 511 currently places, by train number. */
  vehicles: LiveVehicle[];
}

/** Every current and planned alert on the line, unfiltered, by id. The header follows 511's service-alerts feed (polled every 5 min). */
export interface AlertsView extends LiveHeader {
  alerts: LiveAlert[];
}

// ── Every system the map draws (services/live internal/netview) ─────────────

/** Where a network vehicle's position came from: the operator's own report, its expected stop times, or the timetable. */
export type PositionSourceKind = "reported" | "estimated" | "timetable";

/** A stop on the vehicle's line: metres along it, and when the train left it (`prev`) or is expected at it (`next`). */
export interface NetworkStop {
  station: string;
  alongM: number;
  at: string;
}

/** One train on one line of any system. */
export interface NetworkVehicle {
  /** Caltrain: the train number; others "<system>:<trip id>". */
  id: string;
  system: SystemId;
  /** A network line id ("bart:red"; Caltrain's is "caltrain"). */
  line: string;
  alongM: number;
  /** Travelling toward the line's start. */
  reverse?: boolean;
  /** When `alongM` was true. */
  asOf: string;
  source: PositionSourceKind;
  /** The station it is stopped at. */
  standing?: string;
  /** Absent until the trip has been seen to leave a stop (a trip first seen mid-run): draw no tail. */
  prev?: NetworkStop;
  next?: NetworkStop;
  /** Caltrain: "Local 150". */
  label?: string;
  destination?: string;
  provenance: Provenance;
}

/** One system's row: how fresh its feed is and what it gives. */
export interface NetworkSystemStatus {
  system: SystemId;
  feed: string;
  positions: "reported" | "estimated" | "none";
  asOf: string | null;
  stale: boolean;
  vehicles: number;
  /** Left out: an unknown stop, or too far from their line. */
  unplaced?: number;
  /** "No live data right now" for a silent system. */
  note?: string;
  /** How often this system's feed is fetched now; absent when the budget has switched it off. */
  everySeconds?: number;
  /** The next timetabled departure, when it has a timetable (ferries, regional rail) and no vehicles in the view (no positions from 511 right now); absent from an older service. */
  nextAt?: string;
}

/** Every system's trains. The header follows 511's regional positions feed. */
export interface NetworkView extends LiveHeader {
  /** How often Caltrain's positions are fetched now (it depends on how many keys the service has): pass it to `positionsNote`. Each row has its own. */
  everySeconds: number;
  /** Every system in the network file, in its order. */
  systems: NetworkSystemStatus[];
  /** By id. */
  vehicles: NetworkVehicle[];
}

export interface ConnectionDeparture {
  line: string;
  lineName: string;
  color: string;
  destination?: string;
  at: string;
  /** live (511's), estimated (BART's own stop times) or timetable. */
  source: "live" | "estimated" | "timetable";
  provenance: Provenance;
}

/** A system a Caltrain station connects to, and its next departures there. */
export interface ConnectionSystem {
  system: SystemId;
  /** That system's station here, and its name. */
  station: string;
  name: string;
  feed: string;
  stale: boolean;
  asOf: string | null;
  /** The next 4, soonest first. Empty for a silent system with no timetable here. */
  departures: ConnectionDeparture[];
  /** "No live times right now" for BART, VTA or Muni with a silent feed. */
  note?: string;
}

/** The next departures of each system a Caltrain station connects to. */
export interface ConnectionsView extends LiveHeader {
  station: string;
  /** One per connecting system, in the network file's order; empty for a station with none. */
  systems: ConnectionSystem[];
}

export type LiveView = StationView | TripView | VehiclesView | AlertsView | NetworkView | ConnectionsView;

/**
 * What to follow: a station id ("san-jose-diridon"), a train number (526 or "526"), every vehicle, every alert on
 * the line, every system's trains ("network"), or a station's connections ("connections:millbrae").
 */
export type Topic = string | number;

export type ResolvedTopic =
  | { kind: "station"; id: string }
  | { kind: "trip"; train: number }
  | { kind: "vehicles" }
  | { kind: "alerts" }
  | { kind: "network" }
  | { kind: "connections"; id: string };

export type ViewFor<T extends ResolvedTopic> = T extends { kind: "station" }
  ? StationView
  : T extends { kind: "trip" }
    ? TripView
    : T extends { kind: "alerts" }
      ? AlertsView
      : T extends { kind: "network" }
        ? NetworkView
        : T extends { kind: "connections" }
          ? ConnectionsView
          : VehiclesView;

/**
 * Train numbers are digits (holiday trips "M143" print as 143); "vehicles" is the map stream, "alerts" the line's
 * alerts, "network" every system's trains, "connections:<station>" a station's connections; anything else is a
 * station id.
 */
export function resolveTopic(topic: Topic): ResolvedTopic {
  if (typeof topic === "number") return { kind: "trip", train: topic };
  if (topic === "vehicles") return { kind: "vehicles" };
  if (topic === "alerts") return { kind: "alerts" };
  if (topic === "network") return { kind: "network" };
  if (topic.startsWith("connections:")) return { kind: "connections", id: topic.slice("connections:".length) };
  const m = /^M?(\d+)$/.exec(topic);
  if (m) return { kind: "trip", train: Number(m[1]) };
  return { kind: "station", id: topic };
}

export function topicPath(t: ResolvedTopic): string {
  switch (t.kind) {
    case "station":
      return `station/${encodeURIComponent(t.id)}`;
    case "trip":
      return `trip/${t.train}`;
    case "vehicles":
      return "vehicles";
    case "alerts":
      return "alerts";
    case "network":
      return "network";
    case "connections":
      return `connections/${encodeURIComponent(t.id)}`;
  }
}

// ── Wire format → package types ─────────────────────────────────────────────

/* The service writes train numbers as strings. */
type Wire = Record<string, unknown>;
const num = (v: unknown): number => (typeof v === "number" ? v : Number(String(v).replace(/^M/, "")));
/* An alert can name a trip the schedule doesn't have (a special); it can't match a train number, so it is dropped. */
const nums = (vs: unknown[]): number[] => vs.map(num).filter((n) => Number.isFinite(n));
const header = (w: Wire): LiveHeader => ({ asOf: (w.asOf as string | null) ?? null, stale: Boolean(w.stale), source: w.source as LiveHeader["source"] });
/* Only what the service sent: an older service sends neither, and the alerts' age stays unknown. */
const alertsFreshness = (w: Wire): AlertsFreshness => {
  const out: AlertsFreshness = {};
  if ("alertsAsOf" in w) out.alertsAsOf = (w.alertsAsOf as string | null) ?? null;
  if ("alertsStale" in w) out.alertsStale = Boolean(w.alertsStale);
  return out;
};

export function normalizeAlert(a: Wire): LiveAlert {
  const affects = a.affects as Wire;
  return { ...(a as unknown as LiveAlert), affects: { ...(affects as unknown as LiveAlert["affects"]), trainNumbers: nums((affects.trainNumbers as unknown[]) ?? []) } };
}
export function normalizeDeparture(d: Wire): LiveDeparture {
  return { ...(d as unknown as LiveDeparture), train: num(d.train), status: d.status as DepartureStatus };
}
export function normalizeVehicle(v: Wire): LiveVehicle {
  return { ...(v as unknown as LiveVehicle), train: num(v.train) };
}

export function normalizeView(t: ResolvedTopic, w: Wire): LiveView {
  const alerts = ((w.alerts as Wire[] | undefined) ?? []).map(normalizeAlert);
  switch (t.kind) {
    case "station":
      return { ...header(w), ...alertsFreshness(w), station: w.station as string, departures: ((w.departures as Wire[]) ?? []).map(normalizeDeparture), alerts };
    case "trip":
      return {
        ...(w as unknown as TripView),
        ...header(w),
        ...alertsFreshness(w),
        train: num(w.train),
        stops: (w.stops as TripStopView[]) ?? [],
        position: w.position ? normalizeVehicle(w.position as Wire) : null,
        alerts,
      };
    case "vehicles":
      return { ...header(w), vehicles: ((w.vehicles as Wire[]) ?? []).map(normalizeVehicle) };
    case "alerts":
      return { ...header(w), alerts: alerts.sort(byId) };
    case "network":
      return {
        ...header(w),
        everySeconds: Number(w.everySeconds) || 0,
        systems: (w.systems as NetworkSystemStatus[]) ?? [],
        vehicles: [...((w.vehicles as NetworkVehicle[]) ?? [])].sort(byId),
      };
    case "connections":
      return { ...header(w), station: w.station as string, systems: (w.systems as ConnectionSystem[]) ?? [] };
  }
}

// ── The client algorithm (README › Events) ──────────────────────────────────

interface Changes {
  upsert?: Wire[];
  remove?: string[];
}

function applyChanges<T>(items: T[], c: Changes | undefined, key: (x: T) => string, norm: (w: Wire) => T): T[] {
  if (!c) return items;
  const remove = new Set(c.remove ?? []);
  const upserts = (c.upsert ?? []).map(norm);
  const byKey = new Map(upserts.map((x) => [key(x), x]));
  const out = items.filter((x) => !remove.has(key(x)) && !byKey.has(key(x)));
  return [...out, ...upserts];
}

const byTrain = (a: { train: number }, b: { train: number }) => a.train - b.train;
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Apply a `patch` event's data to the view it follows. */
export function applyPatch<V extends LiveView>(t: ResolvedTopic, view: V, patch: Wire): V {
  const h = header(patch);
  const alerts = (v: { alerts: LiveAlert[] }) => applyChanges(v.alerts, patch.alerts as Changes | undefined, (a) => a.id, normalizeAlert).sort(byId);
  switch (t.kind) {
    case "station": {
      const v = view as StationView;
      const departures = applyChanges(v.departures, patch.departures as Changes | undefined, (d) => String(d.train), normalizeDeparture).sort(
        (a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || a.train - b.train,
      );
      return { ...v, ...h, ...alertsFreshness(patch), departures, alerts: patch.alerts ? alerts(v) : v.alerts } as V;
    }
    case "trip": {
      const v = view as TripView;
      const upserts = new Map(((patch.stops as Changes | undefined)?.upsert as unknown as TripStopView[] | undefined)?.map((s) => [s.stationId, s]) ?? []);
      const next: TripView = {
        ...v,
        ...h,
        ...alertsFreshness(patch),
        // Stops keep their order; a patch replaces them in place.
        stops: upserts.size ? v.stops.map((s) => upserts.get(s.stationId) ?? s) : v.stops,
        alerts: patch.alerts ? alerts(v) : v.alerts,
      };
      if (typeof patch.status === "string" && patch.status) next.status = patch.status as TripView["status"];
      if ("position" in patch) next.position = patch.position ? normalizeVehicle(patch.position as Wire) : null;
      return next as V;
    }
    case "vehicles": {
      const v = view as VehiclesView;
      const vehicles = applyChanges(v.vehicles, patch.vehicles as Changes | undefined, (x) => String(x.train), normalizeVehicle).sort(byTrain);
      return { ...v, ...h, vehicles } as V;
    }
    case "alerts": {
      const v = view as AlertsView;
      return { ...v, ...h, alerts: patch.alerts ? alerts(v) : v.alerts } as V;
    }
    case "network": {
      const v = view as NetworkView;
      const vehicles = applyChanges(v.vehicles, patch.vehicles as Changes | undefined, (x) => x.id, (w) => w as unknown as NetworkVehicle).sort(byId);
      const next: NetworkView = { ...v, ...h, vehicles };
      if (typeof patch.everySeconds === "number") next.everySeconds = patch.everySeconds;
      // The systems' rows come whole when any changed.
      if (Array.isArray(patch.systems)) next.systems = patch.systems as NetworkSystemStatus[];
      return next as V;
    }
    case "connections": {
      const v = view as ConnectionsView;
      return { ...v, ...h, systems: Array.isArray(patch.systems) ? (patch.systems as ConnectionSystem[]) : v.systems } as V;
    }
  }
}

/** Apply a `freshness` event: only the header changes, and on station and trip streams the alerts' own freshness. */
export function applyFreshness<V extends LiveView>(view: V, data: Wire): V {
  return { ...view, ...header(data), ...alertsFreshness(data) };
}
