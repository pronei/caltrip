import type { CSSProperties } from "react";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./Compass.module.css";

export type CompassProps = {
  /** Map bearing in degrees (40 on the phone Line tier, 0 = north-up). */
  bearing: number;
  /** Reset the map to north-up. */
  onReset: () => void;
  className?: string;
};

/** A 40px round button with a north arrow that follows the map's bearing; tapping it turns the map north-up. */
export function Compass({ bearing, onReset, className }: CompassProps) {
  const deg = Math.round((((bearing % 360) + 540) % 360) - 180);
  const label = deg === 0 ? "North, map is north-up" : `North, map turned ${Math.abs(deg)} degrees; reset`;
  return (
    <button type="button" className={cx(s.root, "ct-motion", className)} aria-label={label} onClick={onReset} style={{ "--ct-compass": `${-deg}deg` } as CSSProperties}>
      <span className={s.needle}><Icon name="north" size={20} /></span>
    </button>
  );
}
