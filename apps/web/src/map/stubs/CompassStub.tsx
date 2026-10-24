// Stub of the kit's Compass (docs/kit.md › Map; thread/kit has the same props and wording) until the kit merges;
// then import { Compass } from "@caltrip/ui".
import { cx } from "../format";
import s from "./CompassStub.module.css";

export type CompassStubProps = {
  /** The map's bearing in degrees (MapLibre's: the compass direction at the top of the screen). */
  bearing: number;
  onReset: () => void;
  className?: string;
};

/** A round button with a north arrow that points north on the turned map; pressing it turns the map north-up. */
export function CompassStub({ bearing, onReset, className }: CompassStubProps) {
  const deg = Math.round((((bearing % 360) + 540) % 360) - 180);
  const label = deg === 0 ? "North, map is north-up" : `North, map turned ${Math.abs(deg)} degrees; reset`;
  return (
    <button type="button" className={cx(s.root, className)} aria-label={label} onClick={onReset}>
      <span className={s.face} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" className={cx(s.needle, "ct-motion")} style={{ transform: `rotate(${-deg}deg)` }}>
          <path d="M12 3.5 17.5 20 12 16.5 6.5 20z" />
        </svg>
      </span>
    </button>
  );
}
