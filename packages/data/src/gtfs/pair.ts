/**
 * Trips between two stations by service day: next, last and first trains. Pure and small, so the same code runs
 * at build time over the whole schedule (`Schedule.lastDeparture`) and in islands over one origin's file
 * (`/schedule/<origin>.json`, see `origin.ts`). No JSON import here: callers hand in the data.
 *
 * Service days follow GTFS: a day's trains can run past midnight ("24:05"), times count from noon minus 12 h on
 * the service date (right on DST days), and calendars add or remove dates (holidays).
 */
import { localParts, serviceTimeToEpoch, toMinutes } from "../time.ts";
import type { Direction, HHMM, ScheduleCalendar, Service, TrainStop } from "../types.ts";

/** What the pair queries need: calendars and trains with their stops. `ScheduleData` fits, and so does an origin file. */
export interface PairSource {
  timezone: string;
  calendars: Record<string, ScheduleCalendar>;
  /** `origin` is the station the train starts from when `stops` begins later (an origin file's trains do); absent, `stops[0]` is it. */
  trains: { number: number; service: Service; direction: Direction; calendarId: string; origin?: string; stops: TrainStop[] }[];
}

/** One train from `from` to `to` on one service day. */
export interface PairTrip {
  train: number;
  service: Service;
  direction: Direction;
  /** "2026-10-22": the service day, which can be the calendar day before the departure (after-midnight trains). */
  serviceDate: string;
  /** Service-day times at `from` and `to` ("24:05" past midnight). */
  departs: HHMM;
  arrives: HHMM;
  /** Stops after `from`, up to and including `to`. */
  stops: TrainStop[];
  /** Station ids of the train's whole run: where it starts (maybe before `from`) and where it ends (maybe after `to`). */
  origin: string;
  terminus: string;
  /**
   * Stations between `from` and `to` that this train runs through without calling at, though another train on the
   * same service day does: an Express skips them, a Local doesn't. Stations nobody calls at that day (Stanford, Broadway
   * on a weekday) are not counted, so the number matches what a rider sees on the platforms.
   */
  skipped: number;
  /** Epoch milliseconds of the departure. */
  departsAt: number;
  provenance: "schedule";
}

/** "2026-10-22" moved by `days` ("2026-10-22", -1 → "2026-10-21"). */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whether a calendar runs on a date, holidays included. */
export function runsOn(c: ScheduleCalendar, date: string): boolean {
  const ymd = date.replaceAll("-", "");
  if (c.removed.includes(ymd)) return false;
  if (c.added.includes(ymd)) return true;
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  return c.start !== "" && c.start <= ymd && ymd <= c.end && c.days[weekday]!;
}

/** Every train from `from` to `to` on one service day, in departure order. */
export function tripsOn(src: PairSource, from: string, to: string, date: string): PairTrip[] {
  const out: PairTrip[] = [];
  for (const t of src.trains) {
    const cal = src.calendars[t.calendarId];
    if (!cal || !runsOn(cal, date)) continue;
    const i = t.stops.findIndex((s) => s.stationId === from);
    if (i < 0) continue;
    const j = t.stops.findIndex((s, k) => k > i && s.stationId === to);
    if (j < 0) continue;
    const departs = t.stops[i]!.departs, last = t.stops[j]!;
    out.push({
      train: t.number, service: t.service, direction: t.direction, serviceDate: date, departs, arrives: last.arrives ?? last.departs,
      stops: t.stops.slice(i + 1, j + 1), origin: t.origin ?? t.stops[0]!.stationId, terminus: t.stops.at(-1)!.stationId, skipped: 0,
      departsAt: serviceTimeToEpoch(date, departs, src.timezone), provenance: "schedule",
    });
  }
  // The stations the day's trains call at between the two: what a train that calls at fewer of them skips.
  const called = new Set(out.flatMap((t) => t.stops.slice(0, -1).map((s) => s.stationId)));
  for (const t of out) t.skipped = called.size - (t.stops.length - 1);
  return out.sort((a, b) => toMinutes(a.departs) - toMinutes(b.departs) || a.train - b.train);
}

const epoch = (at: Date | string | number) => new Date(at).getTime();

/** The trains leaving at or after `at` (or up to `departedWithin` minutes before), across service days, in order. */
export function nextTrips(src: PairSource, from: string, to: string, at: Date | string | number, opts: { departedWithin?: number; limit?: number } = {}): PairTrip[] {
  const t = epoch(at) - (opts.departedWithin ?? 0) * 60_000;
  const today = localParts(at, src.timezone).date;
  const out = [-1, 0, 1].flatMap((k) => tripsOn(src, from, to, shiftDate(today, k))).filter((x) => x.departsAt >= t).sort((a, b) => a.departsAt - b.departsAt);
  return opts.limit === undefined ? out : out.slice(0, opts.limit);
}

/**
 * Tonight's last train: the last trip of the service day in effect at `at`. That is yesterday's service while one
 * of its trains has yet to leave (00:45 after a 24:05 last train is still yesterday's night), otherwise today's.
 * When the last train has already gone, returns it anyway (its `departsAt` is before `at`) so a screen can say
 * when it left. Undefined when no train runs between the two stations on either day.
 */
export function lastDeparture(src: PairSource, from: string, to: string, at: Date | string | number): PairTrip | undefined {
  const t = epoch(at);
  const today = localParts(at, src.timezone).date;
  const yesterday = tripsOn(src, from, to, shiftDate(today, -1)), day = tripsOn(src, from, to, today);
  // Yesterday's night is still running.
  if (yesterday.length && yesterday.at(-1)!.departsAt >= t) return yesterday.at(-1);
  // Today's service has started (or there was nothing yesterday): today's last.
  if (day.length && (day[0]!.departsAt <= t || !yesterday.length)) return day.at(-1);
  // Between services: the last train that left.
  return yesterday.at(-1);
}

/**
 * When service resumes: the first train of the next service day to start at or after `at` (the 4:55 AM after a
 * night, the later first train on a Saturday or a holiday). Looks up to `horizonDays` ahead.
 */
export function firstDeparture(src: PairSource, from: string, to: string, at: Date | string | number, horizonDays = 8): PairTrip | undefined {
  const t = epoch(at);
  const today = localParts(at, src.timezone).date;
  for (let k = -1; k <= horizonDays; k++) {
    const first = tripsOn(src, from, to, shiftDate(today, k))[0];
    if (first && first.departsAt >= t) return first;
  }
  return undefined;
}
