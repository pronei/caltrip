import { LiveDot } from "../LiveDot/LiveDot";
import { cx } from "../../lib/format";
import s from "./DayPart.module.css";

export type DayPartProps = {
  /** Picks the word: morning (4–11), midday (11–16), evening (16–21), late night (21–4). */
  now: Date;
  /** Age of live data; omit to hide the LiveDot (schedule only). */
  ageSeconds?: number;
  /** Replace the generated eyebrow, e.g. "Last train tonight". */
  label?: string;
  className?: string;
};

/** "morning" | "midday" | "evening" | "late night" for a time of day. */
export function partOfDay(now: Date): "morning" | "midday" | "evening" | "late night" {
  const h = now.getHours();
  if (h >= 4 && h < 11) return "morning";
  if (h >= 11 && h < 16) return "midday";
  if (h >= 16 && h < 21) return "evening";
  return "late night";
}

/** The eyebrow over the Now hero: "Your evening trip" from the time of day, with the LiveDot beside it. */
export function DayPart({ now, ageSeconds, label, className }: DayPartProps) {
  return (
    <p className={cx(s.root, className)}>
      <span className={s.eyebrow}>{label ?? `Your ${partOfDay(now)} trip`}</span>
      {ageSeconds !== undefined ? <LiveDot ageSeconds={ageSeconds} /> : null}
    </p>
  );
}
