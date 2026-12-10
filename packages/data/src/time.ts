/** Time on the service day. No dependencies: Intl does the time-zone work. */
import type { HHMM } from "./types.ts";

export const TIMEZONE = "America/Los_Angeles";

/** "18:20" → 1100. Accepts GTFS times past midnight ("24:38" → 1478). */
export function toMinutes(t: HHMM): number {
  const [h = "0", m = "0"] = t.split(":");
  return Number(h) * 60 + Number(m);
}

/** 1100 → "18:20"; 1478 → "24:38". A fraction rounds to the nearest minute, into the next hour if need be (119.6 → "02:00"). */
export function fromMinutes(minutes: number): HHMM {
  const whole = Math.round(minutes);
  const h = Math.floor(whole / 60);
  const m = whole - h * 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Service-day time → wall clock: "24:38" → "00:38". */
export function toWallClock(t: HHMM): HHMM {
  return fromMinutes(toMinutes(t) % 1440);
}

/** Adds minutes to a service-day time, keeping the service-day convention. */
export function addMinutes(t: HHMM, minutes: number): HHMM {
  return fromMinutes(toMinutes(t) + minutes);
}

export interface LocalParts {
  /** "2026-10-22" */
  date: string;
  /** "20261022", the GTFS calendar form. */
  ymd: string;
  /** 0 = Monday … 6 = Sunday, like calendar.txt. */
  weekday: number;
  /** Minutes since local midnight, with seconds as a fraction. */
  minutes: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

/** A moment as the local date and time in `tz`. */
export function localParts(at: Date | string | number, tz = TIMEZONE): LocalParts {
  const d = new Date(at);
  const p = Object.fromEntries(formatter(tz).formatToParts(d).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  return { date, ymd: date.replaceAll("-", ""), weekday, minutes: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60 };
}

/** The calendar day before `date` ("2026-10-22" → "2026-10-21"). */
export function previousDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Offset of `tz` from UTC in minutes at a moment (PDT → −420). */
export function offsetMinutes(at: Date | number, tz = TIMEZONE): number {
  const p = localParts(at, tz);
  const asUtc = Date.UTC(Number(p.date.slice(0, 4)), Number(p.date.slice(5, 7)) - 1, Number(p.date.slice(8, 10))) + p.minutes * 60_000;
  return Math.round((asUtc - new Date(at).getTime()) / 60_000);
}

/**
 * Epoch milliseconds for a service-day time. GTFS measures times from "noon minus
 * 12 h" on the service date, which keeps DST-change days right.
 */
export function serviceTimeToEpoch(date: string, t: HHMM, tz = TIMEZONE): number {
  const noonUtc = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), 12);
  const noon = noonUtc - offsetMinutes(noonUtc, tz) * 60_000;
  return noon - 12 * 3_600_000 + toMinutes(t) * 60_000;
}

/** ISO 8601 with the local offset: "2026-10-22T17:57:00-07:00". */
export function toLocalIso(at: Date | number, tz = TIMEZONE): string {
  const p = localParts(at, tz);
  const off = offsetMinutes(at, tz);
  const sign = off < 0 ? "-" : "+";
  const abs = Math.abs(off);
  const secs = Math.floor((p.minutes % 1) * 60 + 1e-6);
  return `${p.date}T${fromMinutes(Math.floor(p.minutes))}:${String(secs).padStart(2, "0")}${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/** Service-day time → 12-hour clock for copy: "18:20" → "6:20", or "6:20 PM" with `meridiem`. */
export function formatTime(t: HHMM, opts: { meridiem?: boolean } = {}): string {
  const m = toMinutes(t) % 1440;
  const h = Math.floor(m / 60);
  const clock = `${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`;
  return opts.meridiem ? `${clock} ${h < 12 ? "AM" : "PM"}` : clock;
}
