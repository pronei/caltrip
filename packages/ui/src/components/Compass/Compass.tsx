import type { CSSProperties } from "react";
import { cx } from "../../lib/format";
import s from "./Compass.module.css";

export type CompassProps = {
  /** Map bearing in degrees (40 on the phone Line tier, 0 = north-up). */
  bearing: number;
  /** Reset the map to north-up. */
  onReset: () => void;
  className?: string;
};

/** A 40px round button with a two-tone north arrow that follows the map's bearing; tapping it turns the map north-up. */
export function Compass({ bearing, onReset, className }: CompassProps) {
  const deg = Math.round((((bearing % 360) + 540) % 360) - 180);
  const label = deg === 0 ? "North, map is north-up" : `North, map turned ${Math.abs(deg)} degrees; reset`;
  return (
    <button type="button" className={cx(s.root, "ct-motion", className)} aria-label={label} onClick={onReset} style={{ "--ct-compass": `${-deg}deg` } as CSSProperties}>
      <span className={s.needle}>
        {/* North half: long, solid signal. South half: short, hollow ink-3. Told apart by shape, not colour alone. */}
        <svg width={20} height={20} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path className={s.north} d="M12 1.5 16.5 13h-9z" />
          <path className={s.south} d="M7.5 13h9L12 21z" />
        </svg>
      </span>
    </button>
  );
}
