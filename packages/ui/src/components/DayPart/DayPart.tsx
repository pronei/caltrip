import type { ReactNode } from "react";
import { clockParts, cx } from "../../lib/format";
import s from "./DayPart.module.css";

export type DayPartProps = {
  /** Picks the word: morning (4–11), midday (11–16), evening (16–21), late night (21–4). */
  now: Date;
  /** IANA zone the clock is read in; defaults to the line's, America/Los_Angeles. */
  timeZone?: string;
  /** At the end of the row: Sources, the live mark with its age and its card. */
  live?: ReactNode;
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

/** The eyebrow over the Now hero: "Your evening trip" from the time of day, with where its live data comes from beside it. */
export function DayPart({ now, timeZone, live, label, className }: DayPartProps) {
  return (
    <div className={cx(s.root, className)}>
      <span className={s.eyebrow}>{label ?? `Your ${partOfDay(now, timeZone)} trip`}</span>
      {live}
    </div>
  );
}
