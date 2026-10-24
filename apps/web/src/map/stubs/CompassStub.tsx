// Stub of the kit's Compass (docs/kit.md › Map) until the kit's Map group merges; then import { Compass } from "@caltrip/ui".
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
  const turned = Math.round(Math.abs(bearing));
  const label = turned === 0 ? "Map faces north" : `North, map turned ${turned} degrees; reset`;
  return (
    <button type="button" className={cx(s.root, className)} aria-label={label} aria-disabled={turned === 0 || undefined} onClick={() => turned && onReset()}>
      <span className={s.face} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" className={cx(s.needle, "ct-motion")} style={{ transform: `rotate(${-bearing}deg)` }}>
          <path d="M12 3.5 17.5 20 12 16.5 6.5 20z" />
        </svg>
      </span>
    </button>
  );
}
