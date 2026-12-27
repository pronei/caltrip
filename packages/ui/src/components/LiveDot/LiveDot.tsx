import { cx, formatAge, STALE_AFTER_SECONDS } from "../../lib/format";
import { LiveMark } from "../LiveMark/LiveMark";
import s from "./LiveDot.module.css";

export type LiveDotProps = {
  /** Seconds since the last real-time update from 511. */
  ageSeconds: number;
  /** Force the stale state. Defaults to true once `ageSeconds` passes 90. */
  stale?: boolean;
  className?: string;
};

/** @deprecated Use Sources (the label as a button, with its card) or LiveMark. The mark with its age as plain text, kept for one release. */
export function LiveDot({ ageSeconds, stale, className }: LiveDotProps) {
  const isStale = stale ?? ageSeconds > STALE_AFTER_SECONDS;
  return (
    <span className={cx(s.root, className)}>
      <LiveMark state={isStale ? "stale" : "live"} />
      <span>{isStale ? `Stale · ${formatAge(ageSeconds)}` : `Live · ${formatAge(ageSeconds)} ago`}</span>
    </span>
  );
}
