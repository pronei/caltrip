import { useEffect, useRef } from "react";
import { cx, formatAge, STALE_AFTER_SECONDS } from "../../lib/format";
import { beat } from "../../lib/motion";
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
  const ref = useRef<HTMLSpanElement>(null);
  // Every live dot on a screen pulses on one beat: phase-lock on mount and whenever the dot stops being stale.
  useEffect(() => {
    if (!isStale && ref.current) beat(ref.current);
  }, [isStale]);
  return (
    <span ref={ref} className={cx(s.root, isStale && s.stale, "ct-motion", className)}>
      <span className={s.dot} aria-hidden="true">{isStale ? null : <span className={cx(s.pulse, "ct-signal")} />}</span>
      <span className={s.text}>{text}</span>
    </span>
  );
}
