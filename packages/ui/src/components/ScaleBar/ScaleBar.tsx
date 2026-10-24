import { cx } from "../../lib/format";
import s from "./ScaleBar.module.css";

export type ScaleBarProps = {
  /** Ground distance the bar stands for: 10000 → "10 km", 500 → "500 m". */
  meters: number;
  /** Bar length on screen at the current zoom. */
  pixels: number;
  className?: string;
};

/** "10 km" or "500 m" as km above 1000 m. */
export function formatDistance(meters: number): string {
  return meters >= 1000 ? `${Number((meters / 1000).toFixed(1))} km` : `${Math.round(meters)} m`;
}

/** An end-capped line with its distance, for the map's corner. Decorative to assistive tech. */
export function ScaleBar({ meters, pixels, className }: ScaleBarProps) {
  return (
    <span className={cx(s.root, className)} aria-hidden="true">
      <span className={s.bar} style={{ width: Math.max(16, Math.round(pixels)) }} />
      <span className={s.label}>{formatDistance(meters)}</span>
    </span>
  );
}
