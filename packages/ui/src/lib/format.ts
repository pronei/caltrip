// Formatting shared by the components. Times arrive as "HH:MM" 24-hour strings from GTFS (which may run past 24:00).

/** "18:20" → { clock: "6:20", meridiem: "PM" }. Hours past 23 (GTFS after-midnight trips) wrap. Never shows seconds. */
export function splitClock(time: string): { clock: string; meridiem: "AM" | "PM" } {
  const [hRaw, mRaw = "0"] = time.split(":");
  const h = ((Number(hRaw) % 24) + 24) % 24;
  const m = Number(mRaw);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { clock: `${h12}:${String(m).padStart(2, "0")}`, meridiem: h < 12 ? "AM" : "PM" };
}

/** "18:20" → "6:20 PM". */
export function formatClock(time: string): string {
  const { clock, meridiem } = splitClock(time);
  return `${clock} ${meridiem}`;
}

/** The line's time zone. Every "now" in the kit is read in this zone, not the machine's: a UTC build server must still say 5:57 PM. */
export const LINE_TIMEZONE = "America/Los_Angeles";

/** Hours, minutes and seconds of a Date as a wall clock in `timeZone` (default: the line's). */
export function clockParts(d: Date, timeZone: string = LINE_TIMEZONE): { hours: number; minutes: number; seconds: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hours: get("hour") % 24, minutes: get("minute"), seconds: get("second") };
}

/** Minutes since midnight of a Date on the line's clock (or `timeZone`). */
export function minutesSinceMidnight(d: Date, timeZone?: string): number {
  const { hours, minutes } = clockParts(d, timeZone);
  return hours * 60 + minutes;
}

/** A Date as "HH:MM" on the line's clock (or `timeZone`). */
export function toHHMM(d: Date, timeZone?: string): string {
  const { hours, minutes } = clockParts(d, timeZone);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Minutes since midnight for "HH:MM" (GTFS hours past 24 kept, so 24:10 sorts after 23:50). */
export function minutesOf(time: string): number {
  const [h, m = "0"] = time.split(":");
  return Number(h) * 60 + Number(m);
}

/** Age of live data as riders read it: "8 s", "1 min", "12 min". */
export function formatAge(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/** Live data older than this is stale: the dot turns `late` and stops pulsing. */
export const STALE_AFTER_SECONDS = 90;

/** Joins class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}
