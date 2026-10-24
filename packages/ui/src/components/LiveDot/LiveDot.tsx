import { cx, formatAge, STALE_AFTER_SECONDS } from "../../lib/format";
import s from "./LiveDot.module.css";

export type LiveDotProps = {
  /** Seconds since the last real-time update from 511. */
  ageSeconds: number;
  /** Force the stale state. Defaults to true once `ageSeconds` passes 90. */
  stale?: boolean;
  className?: string;
};

/** The Signal pulse: a green dot that breathes while live data is fresh, with the age written beside it. */
export function LiveDot({ ageSeconds, stale, className }: LiveDotProps) {
  const isStale = stale ?? ageSeconds > STALE_AFTER_SECONDS;
  const text = isStale ? `Stale · ${formatAge(ageSeconds)}` : `Live · ${formatAge(ageSeconds)} ago`;
  return (
    <span className={cx(s.root, isStale && s.stale, "ct-motion", className)}>
      <span className={s.dot} aria-hidden="true" />
      <span className={s.text}>{text}</span>
    </span>
  );
}
