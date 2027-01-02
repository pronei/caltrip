/**
 * A station's departures from a published schedule, for any system Caltrip has stop times for: its file's shape, and
 * what runs at a moment. Pure and safe in islands; the file is cut at build time by lib/stationSchedule.ts. Nothing here
 * is live, and nothing says which system it is about.
 */
import { localParts, runsOn, serviceTimeToEpoch, shiftDate, type ScheduleCalendar } from "@caltrip/data";

/** One line, one way: what leaves here. */
export type Way = {
  /** The line: "Blue", "SacRT light rail Blue line", a CSS colour. */
  label: string; said: string; color: string;
  /** The end of the line that way: "CRC". */
  toward: string;
  /** Where its trips go, the line's end or short of it. */
  to: string[];
  /** By calendar, each departure in order: its time on the service day, and an index into `to`. */
  times: Record<string, [departs: string, to: number][]>;
};
export type ScheduleFile = {
  id: string;
  /** The system in a sentence, short: "SacRT". */
  by: string;
  timezone: string;
  /** The feed the times are from: its version, and the first and last day it covers ("YYYYMMDD"). */
  feed: { version: string; start: string; end: string };
  calendars: Record<string, ScheduleCalendar>;
  ways: Way[];
};

export type Kind = "weekday" | "saturday" | "sunday";
export const KINDS: readonly Kind[] = ["weekday", "saturday", "sunday"];
/** A kind's first day of the week, counted from Monday. */
const FIRST: Record<Kind, number> = { weekday: 0, saturday: 5, sunday: 6 };
const weekdayOf = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
export const kindOf = (date: string): Kind => (weekdayOf(date) < 5 ? "weekday" : weekdayOf(date) === 5 ? "saturday" : "sunday");

type Dated = Pick<ScheduleFile, "calendars" | "feed">;
/** Whether the schedule covers a date ("2027-01-18"), or when it doesn't, which side it is on. */
export function covers({ feed }: Dated, date: string): "before" | "in" | "after" {
  const ymd = date.replaceAll("-", "");
  return ymd < feed.start ? "before" : ymd > feed.end ? "after" : "in";
}

/** The calendars that run on a date, holidays included. */
export const servicesOn = ({ calendars }: Dated, date: string): string[] => Object.keys(calendars).filter((id) => runsOn(calendars[id]!, date));

/** The nearest ordinary day of a kind to `date`, inside the schedule: one that no calendar adds or drops. */
export function ordinaryDay(file: Dated, kind: Kind, date: string): string | undefined {
  const changed = new Set(Object.values(file.calendars).flatMap((c) => [...c.added, ...c.removed]));
  const at = covers(file, date) === "before" ? dashed(file.feed.start) : covers(file, date) === "after" ? dashed(file.feed.end) : date;
  // A weekday is a Wednesday where there is a choice: some feeds have a Friday of its own.
  const days = Array.from({ length: 43 }, (_, k) => shiftDate(at, k % 2 ? (k + 1) / 2 : -k / 2));
  return days.find((d) => weekdayOf(d) === (kind === "weekday" ? 2 : FIRST[kind]) && !changed.has(d.replaceAll("-", "")) && covers(file, d) === "in");
}
const dashed = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

/**
 * What is not ordinary about a date: it runs another kind of day's service (a holiday), none at all, or one of its own.
 * Undefined on an ordinary day, and outside the schedule.
 */
export function unusual(file: Dated, date: string): Kind | "none" | "other" | undefined {
  if (covers(file, date) !== "in") return undefined;
  const ymd = date.replaceAll("-", "");
  if (!Object.values(file.calendars).some((c) => c.added.includes(ymd) || c.removed.includes(ymd))) return undefined;
  const runs = servicesOn(file, date);
  if (!runs.length) return "none";
  const like = KINDS.find((k) => {
    const day = ordinaryDay(file, k, date);
    return day !== undefined && servicesOn(file, day).join() === runs.join();
  });
  return like === kindOf(date) ? undefined : (like ?? "other");
}

export type Leaves = { departs: string; departsAt: number; to: string };
/** A way's departures on one service day, in order. */
export function departuresOn(file: ScheduleFile, way: Way, date: string): Leaves[] {
  return servicesOn(file, date)
    .flatMap((c) => (way.times[c] ?? []).map(([departs, to]) => ({ departs, departsAt: serviceTimeToEpoch(date, departs, file.timezone), to: way.to[to]! })))
    .sort((a, b) => a.departsAt - b.departsAt);
}

const AHEAD_DAYS = 14;
export type NextBoard = {
  /** The rider's date where the trains are, "2027-01-18". */
  date: string;
  covers: ReturnType<typeof covers>;
  unusual: ReturnType<typeof unusual>;
  /** For each of the file's ways, what leaves from now to the end of the day's service; and when that is nothing, the first after it. */
  ways: { way: Way; rows: Leaves[]; next?: Leaves }[];
};

/**
 * What leaves next each way at a moment: at most `each`, from last night's service that is still running and today's.
 * Trains past midnight belong to the day before, as the schedule has them. A train shows through its own minute.
 */
export function nextBoard(file: ScheduleFile, at: Date | number, each: number): NextBoard {
  const now = Math.floor(new Date(at).getTime() / 60_000) * 60_000, { date } = localParts(now, file.timezone);
  const from = (way: Way, day: string) => departuresOn(file, way, day).filter((d) => d.departsAt >= now);
  return {
    date, covers: covers(file, date), unusual: unusual(file, date),
    ways: file.ways.map((way) => {
      const rows = [...from(way, shiftDate(date, -1)), ...from(way, date)].sort((a, b) => a.departsAt - b.departsAt).slice(0, each);
      if (rows.length) return { way, rows };
      for (let k = 1; k <= AHEAD_DAYS; k++) {
        const [next] = from(way, shiftDate(date, k));
        if (next) return { way, rows, next };
      }
      return { way, rows };
    }),
  };
}

/** The dates inside the schedule that don't run their own kind of day's service, in order, with what they run. */
export function specialDays(file: Dated): { date: string; runs: Kind | "none" | "other" }[] {
  const dates = [...new Set(Object.values(file.calendars).flatMap((c) => [...c.added, ...c.removed]))].sort().map(dashed);
  return dates.flatMap((date) => { const runs = unusual(file, date); return runs ? [{ date, runs }] : []; });
}
