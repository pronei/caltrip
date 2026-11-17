import { LiveDot } from "../LiveDot/LiveDot";
import { clockParts, cx } from "../../lib/format";
import s from "./DayPart.module.css";

export type DayPartProps = {
  /** Picks the word: morning (4–11), midday (11–16), evening (16–21), late night (21–4). */
  now: Date;
  /** IANA zone the clock is read in; defaults to the line's, America/Los_Angeles. */
  timeZone?: string;
  /** Age of live data; omit to hide the LiveDot (schedule only). */
  ageSeconds?: number;
  /** The service's own verdict on staleness, passed to the LiveDot; omit to let the LiveDot judge by age (90 s). */
  stale?: boolean;
  /** Replace the generated eyebrow, e.g. "Last train tonight". */
  label?: string;
  className?: string;
};

/** "morning" | "midday" | "evening" | "late night" for a time of day. */
export function partOfDay(now: Date, timeZone?: string): "morning" | "midday" | "evening" | "late night" {
  const h = clockParts(now, timeZone).hours;
  if (h >= 4 && h < 11) return "morning";
  if (h >= 11 && h < 16) return "midday";
  if (h >= 16 && h < 21) return "evening";
  return "late night";
}

/** The eyebrow over the Now hero: "Your evening trip" from the time of day, with the LiveDot beside it. */
export function DayPart({ now, timeZone, ageSeconds, stale, label, className }: DayPartProps) {
  return (
    <p className={cx(s.root, className)}>
      <span className={s.eyebrow}>{label ?? `Your ${partOfDay(now, timeZone)} trip`}</span>
      {ageSeconds !== undefined ? <LiveDot ageSeconds={ageSeconds} stale={stale} /> : null}
    </p>
  );
}
