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

/** What /map/timetable.json holds: the service day's trains, the real-time layer, and the moment the replay starts. */
export interface TimetablePayload {
  /** ISO 8601 with offset: the scenario's "now", 5:57 PM. */
  now: string;
  data: ScheduleData;
  realtime: RealtimeSnapshot;
}

/**
 * The trains running on `date` that are still out at `from` ("17:57", the replay's start; the clock only runs
 * forward), with the calendars they use; no shapes or fares, because the map draws its own line.
 */
export function timetableSlice(data: ScheduleData, date: string, from = "00:00"): ScheduleData {
  const trains = createSchedule(data)
    .trainsOn(date)
    .filter((t) => toMinutes(t.stops.at(-1)?.arrives ?? t.stops.at(-1)?.departs ?? "99:00") >= toMinutes(from))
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

/** Minutes late per train, from the real-time layer (a stop's delay holds for the rest of the run). */
function delays(realtime: RealtimeSnapshot): Map<number, number> {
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
 * The timetable as a feed: the clock starts at the scenario's 5:57 PM when the page opened (`openedAt`, from
 * performance.now()) and runs in real time; positions go out every 15 s. services/live's vehicle stream can take
 * this shape's place.
 */
export function timetableFeed(payload: TimetablePayload, openedAt = performance.now(), everySeconds = UPDATE_SECONDS): TimetableFeed {
  const schedule = createSchedule(payload.data);
  const start = Date.parse(payload.now);
  const now = () => new Date(start + (performance.now() - openedAt));
  return {
    now,
    schedule,
    realtime: payload.realtime,
    subscribe(cb) {
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        const at = now();
        cb(vehiclesAt(schedule, payload.realtime, at), at);
        // The next update on the replay's 15 s grid, so updates stay evenly spaced whatever the timer drift.
        const elapsed = (at.getTime() - start) / 1000;
        const next = Math.ceil((elapsed + 0.001) / everySeconds) * everySeconds;
        timer = setTimeout(tick, Math.max(50, (next - elapsed) * 1000));
      };
      tick();
      return () => clearTimeout(timer);
    },
  };
}
