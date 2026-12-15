import type { CSSProperties } from "react";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { cx } from "../../lib/format";
import s from "./TrainMark.module.css";

/** How sure the map is of a train's place: just reported, a report getting old, estimated, the timetable, or picked. */
export type TrainMarkState = "reported" | "ageing" | "estimated" | "timetable" | "picked";

export type TrainMarkProps = {
  state: TrainMarkState;
  /** Whose train; default Caltrain (`ink`). */
  system?: SystemKey;
  /** Draws the tail: the stretch of line the train has just covered, which also says which way it runs. */
  moving?: boolean;
  /** A line's own colour, over the system's token, in every state ("#339933" for BART's Green line). Left out, the system's colour. */
  color?: string;
  className?: string;
};

/**
 * One train mark, still, for a key. Each state is its own shape, so none relies on colour: a crisp dot, the dot with
 * a still halo, a smaller dot with no hard edge, a hollow ring, the dot with a ring round it. The map draws the moving
 * versions; this one never animates.
 */
export function TrainMark({ state, system = "caltrain", moving = false, color, className }: TrainMarkProps) {
  return (
    <span
      className={cx(s.root, s[system], className)}
      data-state={state}
      style={color !== undefined ? ({ "--ct-tmk": color } as CSSProperties) : undefined}
    >
      <svg viewBox="0 0 36 24" width="36" height="24" aria-hidden="true" focusable="false">
        {moving ? <path data-part="tail" d="M4 12H18" className={s.tail} /> : null}
        {state === "ageing" ? <circle data-part="halo" cx="24" cy="12" r="9" className={s.halo} /> : null}
        {state === "estimated" ? <circle data-part="halo" cx="24" cy="12" r="8" className={s.haloSoft} /> : null}
        {state === "picked" ? <circle data-part="ring" cx="24" cy="12" r="9.5" className={s.ring} /> : null}
        {state === "timetable" ? (
          <circle data-part="hollow" cx="24" cy="12" r="5" className={s.hollow} />
        ) : state === "estimated" ? (
          <circle data-part="soft" cx="24" cy="12" r="3.5" className={s.soft} />
        ) : (
          <circle data-part="dot" cx="24" cy="12" r="5.5" className={s.dot} />
        )}
      </svg>
    </span>
  );
}
