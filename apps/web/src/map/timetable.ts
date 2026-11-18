// Where trains are and what leaves next, from @caltrip/data: the published timetable (positions interpolated
// between stops by the package's own query) with the real-time layer laid over it. Until services/live is wired
// in, that layer is the fixture scenario's, which is illustrative and says so: 153 boarding at San Jose Diridon,
// 154 running four minutes late, the tracks at San Francisco and Diridon.
//
// The island never imports the schedule JSON: it fetches one slice of it (/map/timetable.json, built by
// timetableSlice at build time) and runs createSchedule over that.
import {
  createSchedule,
  fromMinutes,
  formatTime,
  localParts,
  serviceTimeToEpoch,
  toMinutes,
  type Departure,
  type RealtimeSnapshot,
  type Schedule,
  type ScheduleData,
  type VehiclePosition,
} from "@caltrip/data";
import type { MapDeparture, MapVehicle } from "./model";

/** What /map/timetable.json holds: the trains, the real-time layer, and the moment the replay starts. */
export interface TimetablePayload {
  /** ISO 8601 with offset: the scenario's "now", 5:57 PM. Null without the scenario: the clock is the rider's. */
  now: string | null;
  data: ScheduleData;
  realtime: RealtimeSnapshot;
}

/**
 * The trains running on `date` that are still out at `from` ("17:57", the replay's start; the clock only runs
 * forward), with the calendars they use; no shapes or fares, because the map draws its own line. With `date` null,
 * every train on every calendar.
 */
export function timetableSlice(data: ScheduleData, date: string | null, from = "00:00"): ScheduleData {
  const trains = (date ? createSchedule(data).trainsOn(date) : data.trains)
    .filter((t) => !date || toMinutes(t.stops.at(-1)?.arrives ?? t.stops.at(-1)?.departs ?? "99:00") >= toMinutes(from))
    .map(({ shapeId: _shape, ...t }) => t);
  const used = new Set(trains.map((t) => t.calendarId));
  return {
    ...data,
    calendars: Object.fromEntries(Object.entries(data.calendars).filter(([id]) => used.has(id))),
    trains,
    shapes: {},
    fares: {},
    reducedFares: {},
  };
}

/** No real-time layer: the timetable alone (live positions come from the service's vehicles stream). */
export const NO_REALTIME: RealtimeSnapshot = { asOf: "", provenance: "live", serviceDate: "", trips: [], vehicles: [], alerts: [] };

/** Minutes late per train, from the real-time layer (a stop's delay holds for the rest of the run). */
export function delays(realtime: RealtimeSnapshot): Map<number, number> {
  const out = new Map<number, number>();
  for (const trip of realtime.trips) {
    const d = trip.stops.find((s) => s.delayMinutes)?.delayMinutes;
    if (d) out.set(trip.train, d);
  }
  return out;
}

/** Every train on the line at `at`: timetable positions, with the real-time layer's delays and boarding applied. */
export function vehiclesAt(schedule: Schedule, realtime: RealtimeSnapshot, at: Date | string): MapVehicle[] {
  const t = new Date(at).getTime();
  const late = delays(realtime);
  // A late train is where the timetable had it that many minutes ago.
  const byTrain = new Map<number, VehiclePosition>();
  for (const p of schedule.positionsAt(at)) if (!late.has(p.train)) byTrain.set(p.train, p);
  for (const d of new Set(late.values())) {
    for (const p of schedule.positionsAt(new Date(t - d * 60_000))) {
      if (late.get(p.train) === d) byTrain.set(p.train, { ...p, asOf: new Date(t).toISOString(), provenance: realtime.provenance });
    }
  }
  // Doors open at a station the feed names: the train stands there until it leaves.
  for (const trip of realtime.trips) {
    for (const stop of trip.stops.filter((s) => s.boarding)) {
      const p = byTrain.get(trip.train);
      const train = schedule.train(trip.train);
      const call = train?.stops.find((s) => s.stationId === stop.stationId);
      if (!p || !call || !p.between.includes(stop.stationId)) continue;
      const leaves = serviceTimeToEpoch(realtime.serviceDate, call.departs) + (late.get(trip.train) ?? 0) * 60_000;
      if (t < leaves) byTrain.set(trip.train, { ...p, between: [stop.stationId, stop.stationId], fraction: 0, provenance: realtime.provenance });
    }
  }
  const out: MapVehicle[] = [];
  for (const p of byTrain.values()) {
    const train = schedule.train(p.train);
    if (!train) continue;
    const terminus = train.stops.at(-1)?.stationId;
    out.push({ ...p, service: train.service, direction: train.direction, boarding: p.between[0] === p.between[1] && p.between[0] !== terminus });
  }
  return out.sort((a, b) => a.train - b.train);
}

/** A station's board at `at`: trains leaving in either direction, with the one that just left, soonest first. */
export function boardAt(schedule: Schedule, realtime: RealtimeSnapshot, stationId: string, at: Date | string, limit = 10): MapDeparture[] {
  return schedule.departures(stationId, null, at, { realtime, departedWithin: 1, limit }).flatMap((d) => {
    const train = schedule.train(d.train);
    const last = train?.stops.at(-1)?.stationId;
    if (!train || !last) return [];
    return [{ ...d, direction: train.direction, destination: schedule.station(last)?.name ?? last }];
  });
}

/** Minutes from `at` until a departure leaves, delay included. */
export function minutesUntil(d: Departure, at: Date | string): number {
  return Math.round(toMinutes(d.departs) + (d.delayMinutes ?? 0) - localParts(at).minutes);
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "short", day: "numeric" });

/** "Thursday, Oct 22, 5:57 PM", on the line's clock. */
export function formatWhen(at: Date | string): string {
  const d = new Date(at);
  return `${DAY.format(d)}, ${formatTime(fromMinutes(Math.floor(localParts(d).minutes)), { meridiem: true })}`;
}

/** How often the replay sends positions, like a feed polled every 15 s. */
export const UPDATE_SECONDS = 15;

export interface TimetableFeed {
  /** The replay's clock. */
  now(): Date;
  /** Calls back at once, then on every update; returns the unsubscribe. */
  subscribe(cb: (vehicles: MapVehicle[], at: Date) => void): () => void;
  schedule: Schedule;
  realtime: RealtimeSnapshot;
}

/**
 * The timetable as a feed, positions every 15 s. With the scenario the clock starts at its 5:57 PM when the page
 * opened (`openedAt`, from performance.now()) and runs in real time; otherwise it is `clock`, the rider's (or a
 * replay's) clock. The live service's vehicle positions are laid over it in the island.
 */
export function timetableFeed(payload: TimetablePayload, openedAt = performance.now(), everySeconds = UPDATE_SECONDS, clock: () => Date = () => new Date()): TimetableFeed {
  const schedule = createSchedule(payload.data);
  const start = payload.now ? Date.parse(payload.now) : null;
  const now = start === null ? clock : () => new Date(start + (performance.now() - openedAt));
  return {
    now,
    schedule,
    realtime: payload.realtime,
    subscribe(cb) {
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        const at = now();
        cb(vehiclesAt(schedule, payload.realtime, at), at);
        // The next update on a 15 s grid, so updates stay evenly spaced whatever the timer drift.
        const elapsed = (at.getTime() - (start ?? 0)) / 1000;
        const next = Math.ceil((elapsed + 0.001) / everySeconds) * everySeconds;
        timer = setTimeout(tick, Math.max(50, (next - elapsed) * 1000));
      };
      tick();
      return () => clearTimeout(timer);
    },
  };
}

/**
 * The trains to draw: the live service's positions where it places a train (provenance "live", or "illustrative"
 * from a replay), the timetable's estimate for every other train still running. A live position is 511's reported
 * fix, or, when that fix contradicted 511's own stop updates, the service's estimate from those stop times
 * (`estimated: "stop-times"`, #122), which is kept on the vehicle so every screen can say so.
 */
export function withLiveVehicles(scheduled: MapVehicle[], live: VehiclePosition[] | null, schedule: Schedule): MapVehicle[] {
  if (!live?.length) return scheduled;
  const placed = new Map<number, MapVehicle>();
  for (const v of live as (VehiclePosition & { service?: MapVehicle["service"]; direction?: MapVehicle["direction"] })[]) {
    const t = schedule.train(v.train);
    const service = v.service ?? t?.service, direction = v.direction ?? t?.direction;
    if (!service || !direction) continue;
    const terminus = t?.stops.at(-1)?.stationId;
    placed.set(v.train, { ...v, service, direction, boarding: v.between[0] === v.between[1] && v.between[0] !== terminus });
  }
  return [...scheduled.filter((p) => !placed.has(p.train)), ...placed.values()].sort((a, b) => a.train - b.train);
}
