import type { ReactNode } from "react";
import { cx } from "../../lib/format";
import { LiveMark, type LiveState } from "../LiveMark/LiveMark";
import s from "./SourcesCard.module.css";

export type SourceRow = {
  /** The row's mark, which never pulses: `live`, `stale`, `timetable` (nothing from it, or the timetable's own row), `offline` or `illustrative`. */
  state: LiveState;
  /** What the source gives this screen: "Delays and expected times", "BART". */
  what: string;
  /** Who publishes it, in words: "From 511, checked every 5 min". */
  who: string;
  /** When it last arrived: "8 s ago", "Nothing yet", or the timetable's fetch date, "Nov 16". */
  when?: string;
  /** `when` in full, for a screen reader: "8 seconds ago". */
  whenSpoken?: string;
  /** Under it, what keeps a screenshot true: the clock time, "5:57:12 PM", or the timetable's version. */
  at?: string;
  /** One sentence when the source is late or silent: what that means and what the page does instead. */
  note?: string;
  /** `true` sets the timetable's row on its own ground, under the rest. */
  ground?: boolean;
};

export type SourcesCardProps = {
  /** One row for each source behind this screen, then the timetable. */
  rows: SourceRow[];
  /** A sentence over the rows, when it is true of all of them: offline, no live service, illustrative. */
  children?: ReactNode;
  /** Marks the sentence with the `sand` tag "Illustrative." */
  illustrative?: boolean;
  className?: string;
};

/** The card that says where a screen's numbers come from and when each source last arrived. */
export function SourcesCard({ rows, children, illustrative, className }: SourcesCardProps) {
  return (
    <div className={cx(s.root, className)}>
      <p className={s.title}>Where this comes from</p>
      {children ? <p className={s.top}>{illustrative ? <><span className={s.tag}>Illustrative.</span> </> : null}{children}</p> : null}
      <ul className={s.rows}>
        {rows.map((r) => (
          <li key={r.what} className={cx(s.row, r.ground && s.ground)}>
            <span className={s.mark}><LiveMark state={r.state} still /></span>
            <div className={s.text}>
              <p className={s.what}>{r.what}</p>
              <p className={s.who}>{r.who}</p>
            </div>
            {r.when ? (
              <p className={cx(s.when, r.state === "timetable" && !r.ground && s.quiet)}>
                {r.whenSpoken ? <><span aria-hidden="true">{r.when}</span><span className="ct-sr">{r.whenSpoken}</span></> : r.when}
                {r.at ? <span className={s.at}>{r.whenSpoken ? <span className="ct-sr">, at </span> : null}{r.at}</span> : null}
              </p>
            ) : null}
            {r.note ? <p className={cx(s.note, r.state === "stale" && s.late)}>{r.note}</p> : null}
          </li>
        ))}
      </ul>
      <p className={s.foot}>511 is the Bay Area’s public transit data service. Caltrip is unofficial: Caltrain and 511 don’t run it.</p>
    </div>
  );
}
