/**
 * Schedule + real-time → what a rider sees. Pure and isomorphic: no network, no
 * protobuf, safe to ship to the browser.
 */
import { toMinutes } from "../time.ts";
import type { Departure, DepartureStatus, RealtimeSnapshot, StopRealtime, Train, TripRealtime } from "../types.ts";

/** One scheduled departure before real-time is applied. */
export interface ScheduledDeparture {
  train: Train;
  /** Station the rider boards at. */
  from: string;
  to?: string;
  /** Service date the train runs on, "2026-10-22". */
  serviceDate: string;
}

export interface StopState {
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  boarding?: boolean;
  skipped?: boolean;
  cancelled?: boolean;
  /** True when any of the above came from the snapshot. */
  touched: boolean;
}

/**
 * Real-time state of `train` at `stationId`. Delays carry forward from the last
 * updated stop at or before this one (GTFS-Realtime propagation); tracks,
 * boarding and skips apply to their own stop only.
 */
export function stopState(train: Train, trip: TripRealtime | undefined, stationId: string): StopState {
  if (!trip) return { touched: false };
  const byStation = new Map<string, StopRealtime>(trip.stops.map((s) => [s.stationId, s]));
  let delayMinutes: number | undefined;
  for (const stop of train.stops) {
    const rt = byStation.get(stop.stationId);
    if (rt?.delayMinutes !== undefined) delayMinutes = rt.delayMinutes;
    if (stop.stationId === stationId) break;
  }
  const here = byStation.get(stationId);
  const state: StopState = { touched: false };
  if (delayMinutes !== undefined) state.delayMinutes = delayMinutes;
  if (here?.track !== undefined) state.track = here.track;
  if (here?.trackChangedFrom !== undefined) state.trackChangedFrom = here.trackChangedFrom;
  if (here?.boarding) state.boarding = true;
  if (here?.skipped) state.skipped = true;
  if (trip.cancelled) state.cancelled = true;
  state.touched = Object.keys(state).length > 1;
  return state;
}

function status(state: StopState, expected: number, at: number): DepartureStatus {
  if (state.cancelled || state.skipped) return "cancelled";
  if (state.boarding) return "boarding";
  return expected < at ? "departed" : "scheduled";
}

/**
 * Applies a snapshot to scheduled departures. `at` is minutes on the snapshot's
 * service day (17:57 → 1077). Trips from another service date are left as scheduled.
 */
export function mergeDepartures(rows: ScheduledDeparture[], snapshot: RealtimeSnapshot | undefined, at: (serviceDate: string) => number): Departure[] {
  const trips = new Map<number, TripRealtime>();
  for (const t of snapshot?.trips ?? []) trips.set(t.train, t);
  return rows.map(({ train, from, to, serviceDate }) => {
    const origin = train.stops.find((s) => s.stationId === from);
    if (!origin) throw new Error(`Train ${train.number} does not stop at ${from}`);
    const dest = to === undefined ? undefined : train.stops.find((s) => s.stationId === to);
    const live = snapshot && snapshot.serviceDate === serviceDate ? trips.get(train.number) : undefined;
    const state = stopState(train, live, from);
    const expected = toMinutes(origin.departs) + (state.delayMinutes ?? 0);
    const row: Departure = {
      train: train.number,
      service: train.service,
      departs: origin.departs,
      status: status(state, expected, at(serviceDate)),
      provenance: state.touched && snapshot ? snapshot.provenance : "schedule",
    };
    if (dest) row.arrives = dest.arrives ?? dest.departs;
    if (state.delayMinutes !== undefined) row.delayMinutes = state.delayMinutes;
    if (state.track !== undefined) row.track = state.track;
    if (state.trackChangedFrom !== undefined) row.trackChangedFrom = state.trackChangedFrom;
    return row;
  });
}
