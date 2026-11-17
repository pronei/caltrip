import { cx } from "../../lib/format";
import s from "./LineStrip.module.css";

export type LineStripKeyProps = {
  /** What solid marks are. Default "Live from 511". */
  solidLabel?: string;
  /** What hollow marks are. Default "From the timetable". */
  hollowLabel?: string;
  /** Include "Your trip". Default true. */
  trip?: boolean;
  /** Expose the key to assistive tech. Off by default: the strip's hidden list says all of it in words. */
  announce?: boolean;
  className?: string;
};

/** The strip's always-visible key: the three services, solid against hollow, the rider's trip, late minutes and stops. */
export function LineStripKey({ solidLabel = "Live from 511", hollowLabel = "From the timetable", trip = true, announce = false, className }: LineStripKeyProps) {
  return (
    <ul className={cx(s.key, className)} aria-hidden={announce ? undefined : true}>
      <li><span className={cx(s.swatch, s.express)} />Express</li>
      <li><span className={cx(s.swatch, s.limited)} />Limited</li>
      <li><span className={cx(s.swatch, s.local)} />Local</li>
      <li><span className={cx(s.keyDot, s.solid, s.local)} />{solidLabel}</li>
      <li><span className={cx(s.keyDot, s.hollow, s.local)} />{hollowLabel}</li>
      <li><span className={s.keyLate}>+N</span>N minutes late</li>
      {trip ? <li><span className={s.keyTrip} />Your trip</li> : null}
      <li><span className={cx(s.keyStop, s.express)} />Express stop</li>
      <li><span className={s.keyStop} />Station</li>
    </ul>
  );
}
