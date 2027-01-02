/**
 * Which days trains run, from the published calendars: why a list is empty today, and when the next train leaves.
 * Loaded after hydration with the schedule file it reads (`lib/trips.ts`, the station board); nothing here is in a page's
 * first script. Every day and time comes from the schedule's own calendars.
 */
import { formatTime, localParts, runsOn, serviceTimeToEpoch, shiftDate, type PairSource } from "@caltrip/data";

type Train = PairSource["trains"][number];
export type Leaving = { train: number; departs: string; departsAt: number; terminus: string };
export type ServiceDay = {
  /** A train makes this run on some day of the timetable. */
  ever: boolean;
  /** The next to leave, looking two weeks ahead. */
  next?: Leaving;
  /** The next one leaves on the rider's today, or is the last of tonight's service. */
  today: boolean;
  /** No train at all today: the kind of day that never has one, or just "today" (a holiday, a modified day). */
  quiet?: "weekends" | "weekdays" | "today";
};

const HORIZON_DAYS = 14;
const isWeekend = (weekday: number) => weekday >= 5;

/** The trains `keep` picks that leave `from` and go on: when the next one leaves after `at`, and whether today has any. */
export function serviceDay(src: PairSource, from: string, keep: (t: Train, i: number) => boolean, at: Date | string | number): ServiceDay {
  const t = new Date(at).getTime(), now = localParts(t, src.timezone);
  const runs = src.trains.flatMap((x) => {
    const i = x.stops.findIndex((s) => s.stationId === from), calendar = src.calendars[x.calendarId];
    return calendar && i >= 0 && i < x.stops.length - 1 && keep(x, i) ? [{ x, calendar, departs: x.stops[i]!.departs }] : [];
  });
  let next: Leaving | undefined, day = "";
  for (let k = -1; k <= HORIZON_DAYS && !next; k++) {
    day = shiftDate(now.date, k);
    for (const r of runs) {
      if (!runsOn(r.calendar, day)) continue;
      const departsAt = serviceTimeToEpoch(day, r.departs, src.timezone);
      if (departsAt >= t && (!next || departsAt < next.departsAt)) next = { train: r.x.number, departs: r.departs, departsAt, terminus: r.x.stops.at(-1)!.stationId };
    }
  }
  const today = Boolean(next) && (day <= now.date || localParts(next!.departsAt, src.timezone).date === now.date);
  const weekend = isWeekend(now.weekday);
  const quiet = today || !runs.length || runs.some((r) => runsOn(r.calendar, now.date)) ? undefined
    // The kind of day it is has none in the regular week either; otherwise it is only this date.
    : runs.some((r) => r.calendar.days.some((on, d) => on && isWeekend(d) === weekend)) ? "today" : weekend ? "weekends" : "weekdays";
  return { ever: runs.length > 0, next, today, quiet };
}

/** The trains from one station to another, as `serviceDay` counts them. */
export const pairDays = (src: PairSource, from: string, to: string, at: Date | string | number) =>
  serviceDay(src, from, (t, i) => t.stops.some((s, k) => k > i && s.stationId === to), at);

const longDay = (date: string, more: Intl.DateTimeFormatOptions = {}) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", ...more, timeZone: "UTC" });
/** "Saturday, Dec 26". */
export const dayLabel = (date: string) => longDay(date, { month: "short", day: "numeric" });

/** "Monday 5:52 AM", "today 5:52 AM", or with the date a week or more ahead ("Monday, Jan 4, 5:52 AM"). */
export function whenWords(next: Pick<Leaving, "departs" | "departsAt">, at: Date | string | number, timeZone: string): string {
  const today = localParts(at, timeZone).date, date = localParts(next.departsAt, timeZone).date;
  const time = formatTime(next.departs, { meridiem: true });
  return date === today ? `today ${time}` : date < shiftDate(today, 7) ? `${longDay(date)} ${time}` : `${dayLabel(date)}, ${time}`;
}

/** "Next: Monday 5:52 AM.", or that the published timetable lists none in the days looked at. */
export const nextWords = (d: ServiceDay, at: Date | string | number, timeZone: string): string =>
  d.next ? `Next: ${whenWords(d.next, at, timeZone)}.` : "The published timetable lists none in the next two weeks.";

/** "on weekends", "on weekdays" or "today". */
export const quietWords = (q: NonNullable<ServiceDay["quiet"]>): string => (q === "today" ? "today" : `on ${q}`);
