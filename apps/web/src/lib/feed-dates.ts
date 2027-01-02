/** What dates a schedule covers, in words. Safe in islands. */
const day = (ymd: string, more: Intl.DateTimeFormatOptions = {}) =>
  new Date(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...more, timeZone: "UTC" });

/** "January 3, 2027", from "20270103". */
export const feedDay = (ymd: string): string => day(ymd, { year: "numeric" });

/** "January 3 to April 3, 2027"; each with its year when they differ. Both "YYYYMMDD". */
export function feedDates(start: string, end: string): string {
  return `${day(start, start.slice(0, 4) === end.slice(0, 4) ? {} : { year: "numeric" })} to ${day(end, { year: "numeric" })}`;
}
