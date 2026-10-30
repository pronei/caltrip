/**
 * 511 GTFS-Realtime and SIRI StopMonitoring. Server only: needs
 * TRANSIT_511_API_KEY and decodes protobuf. The browser never calls 511 (the
 * default quota is 60 requests an hour per key); `services/live` polls, and in
 * dev the client replays the fixture scenario instead.
 */
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { realtime as fixtureSnapshot } from "../fixtures/scenario-2026-10-22.ts";
import type { Schedule } from "../gtfs/query.ts";
import { localParts, previousDate, serviceTimeToEpoch, toLocalIso } from "../time.ts";
import type { Alert, AlertSeverity, RealtimeSnapshot, ScheduleTrain, StopRealtime, TripRealtime, VehiclePosition } from "../types.ts";

const { transit_realtime: rt } = GtfsRealtimeBindings;
export type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;
export type FeedKind = "tripupdates" | "vehiclepositions" | "servicealerts";

export const BASE_URL = "https://api.511.org/transit";

export interface LiveOptions {
  apiKey: string;
  /** 511 operator id; Caltrain is CT. */
  agency?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

async function get(path: string, params: Record<string, string>, opts: LiveOptions): Promise<Response> {
  const url = new URL(`${opts.baseUrl ?? BASE_URL}/${path}`);
  url.searchParams.set("api_key", opts.apiKey);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await (opts.fetch ?? fetch)(url);
  // The URL carries the key: report the path only.
  if (!res.ok) throw new Error(`511 ${path} answered ${res.status} ${res.statusText}`);
  return res;
}

export function decodeFeed(bytes: Uint8Array): FeedMessage {
  return rt.FeedMessage.decode(bytes);
}

export async function fetchFeed(kind: FeedKind, opts: LiveOptions): Promise<FeedMessage> {
  const res = await get(kind, { agency: opts.agency ?? "CT" }, opts);
  return decodeFeed(new Uint8Array(await res.arrayBuffer()));
}

/** One SIRI MonitoredStopVisit, flattened. */
export interface StopVisit {
  tripId: string;
  stopId: string;
  /** "2026-10-23", the SIRI DataFrameRef: the service date. */
  serviceDate?: string;
  aimedDeparture?: string;
  expectedDeparture?: string;
  aimedArrival?: string;
  expectedArrival?: string;
  platform?: string;
}

/** Parses a 511 StopMonitoring JSON body (which starts with a BOM). */
export function parseStopMonitoring(body: string): StopVisit[] {
  const json = JSON.parse(body.replace(/^﻿/, ""));
  const visits = json?.ServiceDelivery?.StopMonitoringDelivery?.MonitoredStopVisit ?? [];
  const opt = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
  return (Array.isArray(visits) ? visits : [visits]).map((v: any): StopVisit => {
    const j = v.MonitoredVehicleJourney ?? {};
    const call = j.MonitoredCall ?? {};
    const out: StopVisit = { tripId: String(j.FramedVehicleJourneyRef?.DatedVehicleJourneyRef ?? ""), stopId: String(call.StopPointRef ?? v.MonitoringRef ?? "") };
    const fields = {
      serviceDate: opt(j.FramedVehicleJourneyRef?.DataFrameRef),
      aimedDeparture: opt(call.AimedDepartureTime),
      expectedDeparture: opt(call.ExpectedDepartureTime),
      aimedArrival: opt(call.AimedArrivalTime),
      expectedArrival: opt(call.ExpectedArrivalTime),
      platform: opt(call.DeparturePlatformName) ?? opt(call.ArrivalPlatformName),
    };
    for (const [k, val] of Object.entries(fields)) if (val !== undefined) (out as any)[k] = val;
    return out;
  });
}

/** SIRI StopMonitoring for one platform stop_id (e.g. 70012, San Francisco southbound). */
export async function fetchStopMonitoring(stopCode: string, opts: LiveOptions): Promise<StopVisit[]> {
  const res = await get("StopMonitoring", { agency: opts.agency ?? "CT", stopcode: stopCode, format: "json" }, opts);
  return parseStopMonitoring(await res.text());
}

// ── GTFS-Realtime → RealtimeSnapshot ─────────────────────────────────────────

const num = (v: number | { toNumber(): number } | null | undefined): number | undefined =>
  v === null || v === undefined ? undefined : typeof v === "number" ? v : v.toNumber();

const text = (t: GtfsRealtimeBindings.transit_realtime.ITranslatedString | null | undefined): string =>
  t?.translation?.find((x) => !x.language || x.language.startsWith("en"))?.text ?? t?.translation?.[0]?.text ?? "";

interface Index {
  schedule: Schedule;
  platformToStation: Map<string, string>;
  byTripId: Map<string, ScheduleTrain>;
}

function index(schedule: Schedule): Index {
  const platformToStation = new Map<string, string>();
  for (const s of schedule.data.stations) {
    platformToStation.set(s.gtfsId, s.id);
    for (const id of Object.values(s.platforms)) if (id) platformToStation.set(id, s.id);
    // 511's accessibility alerts name the elevator ("SMT-01-NB") as the stop.
    for (const e of s.elevators ?? []) platformToStation.set(e.id, s.id);
  }
  return { schedule, platformToStation, byTripId: new Map(schedule.data.trains.map((t) => [t.tripId, t])) };
}

/** The service date a trip runs on: its start_date when given, else the day (today or yesterday) it is active. */
function serviceDateFor(ix: Index, train: ScheduleTrain, startDate: string | null | undefined, now: number): string {
  if (startDate && /^\d{8}$/.test(startDate)) return `${startDate.slice(0, 4)}-${startDate.slice(4, 6)}-${startDate.slice(6)}`;
  const today = localParts(now, ix.schedule.data.timezone).date;
  const yesterday = previousDate(today);
  const runs = (d: string) => ix.schedule.calendarsOn(d).has(train.calendarId);
  if (runs(yesterday) && !runs(today)) return yesterday;
  if (runs(yesterday) && runs(today)) {
    const end = train.stops.at(-1)!;
    if (serviceTimeToEpoch(yesterday, end.arrives ?? end.departs, ix.schedule.data.timezone) > now) return yesterday;
  }
  return today;
}

function tripRealtime(ix: Index, tu: GtfsRealtimeBindings.transit_realtime.ITripUpdate, now: number): { trip: TripRealtime; serviceDate: string } | undefined {
  const tripId = tu.trip?.tripId ?? "";
  const train = ix.byTripId.get(tripId);
  if (!train) return undefined;
  const serviceDate = serviceDateFor(ix, train, tu.trip?.startDate, now);
  const tz = ix.schedule.data.timezone;
  const trip: TripRealtime = { train: train.number, stops: [] };
  if (tu.trip?.scheduleRelationship === rt.TripDescriptor.ScheduleRelationship.CANCELED) trip.cancelled = true;
  for (const u of tu.stopTimeUpdate ?? []) {
    const stationId = ix.platformToStation.get(u.stopId ?? "");
    const stop = stationId ? train.stops.find((s) => s.stationId === stationId) : undefined;
    if (!stationId || !stop) continue;
    const s: StopRealtime = { stationId };
    if (u.scheduleRelationship === rt.TripUpdate.StopTimeUpdate.ScheduleRelationship.SKIPPED) s.skipped = true;
    const event = u.departure ?? u.arrival;
    const scheduled = u.departure ? stop.departs : (stop.arrives ?? stop.departs);
    const delaySec = num(event?.delay);
    const time = num(event?.time);
    if (delaySec !== undefined && delaySec !== 0) s.delayMinutes = Math.round(delaySec / 60);
    else if (time) s.delayMinutes = Math.round((time * 1000 - serviceTimeToEpoch(serviceDate, scheduled, tz)) / 60_000);
    else if (delaySec === 0) s.delayMinutes = 0;
    trip.stops.push(s);
  }
  return { trip, serviceDate };
}

/** The pair of consecutive stops a position sits between, by projection onto the straight segments joining them. */
function locate(ix: Index, train: ScheduleTrain, lat: number, lon: number): { between: [string, string]; fraction: number } {
  const kx = Math.cos((lat * Math.PI) / 180);
  let best = { d: Infinity, i: 0, t: 0 };
  const pts = train.stops.map((s) => ix.schedule.station(s.stationId)!);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = (b.lon - a.lon) * kx, dy = b.lat - a.lat;
    const px = (lon - a.lon) * kx, py = lat - a.lat;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
    const d = Math.hypot(px - t * dx, py - t * dy);
    if (d < best.d) best = { d, i, t };
  }
  const a = train.stops[best.i]!.stationId, b = train.stops[best.i + 1]?.stationId ?? a;
  // Within ~150 m of a stop counts as at it.
  const near = (s: { lat: number; lon: number }) => Math.hypot((s.lon - lon) * kx, s.lat - lat) * 111_000 < 150;
  if (near(pts[best.i]!)) return { between: [a, a], fraction: 0 };
  if (pts[best.i + 1] && near(pts[best.i + 1]!)) return { between: [b, b], fraction: 0 };
  return { between: [a, b], fraction: Math.round(best.t * 1000) / 1000 };
}

function severity(alert: GtfsRealtimeBindings.transit_realtime.IAlert, now: number): AlertSeverity {
  const start = num(alert.activePeriod?.[0]?.start);
  if (start && start * 1000 > now) return "planned";
  if (alert.severityLevel === rt.Alert.SeverityLevel.SEVERE) return "major";
  if (alert.severityLevel === rt.Alert.SeverityLevel.WARNING) return "minor";
  const E = rt.Alert.Effect;
  if (alert.effect === E.NO_SERVICE || alert.effect === E.REDUCED_SERVICE || alert.effect === E.DETOUR) return "major";
  if (alert.effect === E.SIGNIFICANT_DELAYS) return "minor";
  return "info";
}

export interface Feeds {
  tripUpdates?: FeedMessage;
  vehiclePositions?: FeedMessage;
  serviceAlerts?: FeedMessage;
}

/** Normalises decoded 511 feeds to stations and train numbers. `now` defaults to the newest feed header. */
export function toSnapshot(schedule: Schedule, feeds: Feeds, now?: number): RealtimeSnapshot {
  const ix = index(schedule);
  const tz = schedule.data.timezone;
  const headerTime = Math.max(...[feeds.tripUpdates, feeds.vehiclePositions, feeds.serviceAlerts].map((f) => (num(f?.header?.timestamp) ?? 0) * 1000));
  const at = now ?? (headerTime > 0 ? headerTime : Date.now());
  const asOf = toLocalIso(at, tz);

  const trips: TripRealtime[] = [];
  const dates = new Map<string, number>();
  for (const e of feeds.tripUpdates?.entity ?? []) {
    if (!e.tripUpdate) continue;
    const r = tripRealtime(ix, e.tripUpdate, at);
    if (!r) continue;
    trips.push(r.trip);
    dates.set(r.serviceDate, (dates.get(r.serviceDate) ?? 0) + 1);
  }

  const serviceDate = [...dates].sort((a, b) => b[1] - a[1])[0]?.[0] ?? localParts(at, tz).date;

  const vehicles: VehiclePosition[] = [];
  for (const e of feeds.vehiclePositions?.entity ?? []) {
    const v = e.vehicle;
    const train = v?.trip?.tripId ? ix.byTripId.get(v.trip.tripId) : undefined;
    if (!v?.position || !train) continue;
    const { latitude: lat, longitude: lon, bearing } = v.position;
    const where = locate(ix, train, lat, lon);
    vehicles.push({
      train: train.number,
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      ...(bearing !== null && bearing !== undefined ? { bearing: Math.round(bearing) } : {}),
      ...where,
      asOf: num(v.timestamp) ? toLocalIso(num(v.timestamp)! * 1000, tz) : asOf,
      provenance: "live",
    });
  }
  // A train stopped at one of its stations, other than the last, is boarding there.
  for (const v of vehicles) {
    if (v.between[0] !== v.between[1]) continue;
    if (ix.schedule.train(v.train, serviceDate)?.stops.at(-1)?.stationId === v.between[0]) continue;
    const trip = trips.find((t) => t.train === v.train) ?? (trips[trips.push({ train: v.train, stops: [] }) - 1]!);
    const stop = trip.stops.find((s) => s.stationId === v.between[0]);
    if (stop) stop.boarding = true;
    else trip.stops.push({ stationId: v.between[0], boarding: true });
  }

  const alerts: Alert[] = [];
  for (const e of feeds.serviceAlerts?.entity ?? []) {
    const a = e.alert;
    if (!a) continue;
    const stationIds = new Set<string>(), trainNumbers = new Set<number>(), routeIds = new Set<string>();
    for (const ie of a.informedEntity ?? []) {
      const st = ie.stopId ? ix.platformToStation.get(ie.stopId) : undefined;
      if (st) stationIds.add(st);
      const tr = ie.trip?.tripId ? ix.byTripId.get(ie.trip.tripId) : undefined;
      if (tr) trainNumbers.add(tr.number);
      if (ie.routeId) routeIds.add(ie.routeId);
    }
    const start = num(a.activePeriod?.[0]?.start);
    const end = num(a.activePeriod?.[0]?.end);
    alerts.push({
      id: e.id,
      severity: severity(a, at),
      title: text(a.headerText),
      body: text(a.descriptionText),
      affects: { stationIds: [...stationIds], trainNumbers: [...trainNumbers], routeIds: [...routeIds] },
      startsAt: toLocalIso(start ? start * 1000 : at, tz),
      ...(end ? { endsAt: toLocalIso(end * 1000, tz) } : {}),
      provenance: "live",
    });
  }

  return { asOf, provenance: "live", serviceDate, trips, vehicles, alerts };
}

/** Folds SIRI visits for one stop into a snapshot: platform names become tracks. */
export function withStopVisits(schedule: Schedule, snapshot: RealtimeSnapshot, visits: StopVisit[]): RealtimeSnapshot {
  const ix = index(schedule);
  const trips = snapshot.trips.map((t) => ({ ...t, stops: t.stops.map((s) => ({ ...s })) }));
  for (const v of visits) {
    const train = ix.byTripId.get(v.tripId);
    const stationId = ix.platformToStation.get(v.stopId);
    if (!train || !stationId || !v.platform) continue;
    let trip = trips.find((t) => t.train === train.number);
    if (!trip) { trip = { train: train.number, stops: [] }; trips.push(trip); }
    const stop = trip.stops.find((s) => s.stationId === stationId);
    if (stop) stop.track = v.platform;
    else trip.stops.push({ stationId, track: v.platform });
  }
  return { ...snapshot, trips };
}

// ── The client the app and services use ─────────────────────────────────────

export interface LiveClient {
  mode: "live" | "replay";
  /** One snapshot. Live mode costs three 511 requests. */
  snapshot(): Promise<RealtimeSnapshot>;
}

export interface LiveClientOptions {
  schedule: Schedule;
  /** Absent → replay. */
  apiKey?: string;
  mode?: "live" | "replay";
  fetch?: typeof fetch;
  /** Replay this snapshot instead of the 2026-10-22 scenario. */
  replay?: RealtimeSnapshot;
}

/**
 * `live` polls 511; `replay` returns the fixture scenario's illustrative
 * snapshot (or `replay`), for dev without a key or without `services/live`.
 */
export function createLiveClient(opts: LiveClientOptions): LiveClient {
  const mode = opts.mode ?? (opts.apiKey ? "live" : "replay");
  if (mode === "replay") {
    const snap = opts.replay ?? fixtureSnapshot;
    return { mode, snapshot: async () => snap };
  }
  if (!opts.apiKey) throw new Error("Live mode needs TRANSIT_511_API_KEY");
  const live: LiveOptions = { apiKey: opts.apiKey, ...(opts.fetch ? { fetch: opts.fetch } : {}) };
  return {
    mode,
    async snapshot() {
      const [tripUpdates, vehiclePositions, serviceAlerts] = await Promise.all([
        fetchFeed("tripupdates", live),
        fetchFeed("vehiclepositions", live),
        fetchFeed("servicealerts", live),
      ]);
      return toSnapshot(opts.schedule, { tripUpdates, vehiclePositions, serviceAlerts });
    },
  };
}
