import { Fragment } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { TrainChip } from "../TrainChip/TrainChip";
import { TimeDisplay } from "../TimeDisplay/TimeDisplay";
import { DelayTag } from "../DelayTag/DelayTag";
import { TrackPill } from "../TrackPill/TrackPill";
import { Legend } from "../Legend/Legend";
import { cx, formatClock, minutesOf, minutesSinceMidnight, toHHMM } from "../../lib/format";
import s from "./Timetable.module.css";

export type TimetableRow = {
  train: string | number;
  service: Service;
  /** "HH:MM" at the origin. */
  departs: string;
  /** "HH:MM" at the destination. */
  arrives: string;
  /** Live data, when the train is inside the live window. */
  delayMinutes?: number;
  track?: string | number;
  trackChangedFrom?: string | number;
};
export type TimetableProps = {
  rows: TimetableRow[];
  /** Splits departed rows from upcoming ones and places the now line. */
  now: Date;
  /** IANA zone the clock is read in; defaults to the line's, America/Los_Angeles. */
  timeZone?: string;
  /** Origin and destination station names, used in the caption. */
  from: string;
  to: string;
  /** Override the caption (default "From → To"). */
  caption?: string;
  /** Adds a Track column (live window only). */
  showTracks?: boolean;
  className?: string;
};

/** The two-station timetable: a real table with departed rows greyed, a red now line, the next train highlighted and a legend. */
export function Timetable({ rows, now, timeZone, from, to, caption, showTracks = false, className }: TimetableProps) {
  const nowMin = minutesSinceMidnight(now, timeZone);
  const sorted = [...rows].sort((a, b) => minutesOf(a.departs) - minutesOf(b.departs));
  const nextIndex = sorted.findIndex((r) => minutesOf(r.departs) >= nowMin);
  const cols = showTracks ? 5 : 4;
  const nowRow = (
    <tr className={s.nowRow}>
      <td colSpan={cols}>
        <span className={cx(s.nowLine, "ct-motion")} aria-hidden="true" />
        <span className={s.nowLabel}>{formatClock(toHHMM(now, timeZone))} · now</span>
      </td>
    </tr>
  );
  return (
    <table className={cx(s.root, className)}>
      <caption className={s.caption}>{caption ?? <>{from}<span aria-hidden="true"> → </span><span className="ct-sr"> to </span>{to}</>}</caption>
      <thead>
        <tr>
          <th scope="col">Train</th>
          <th scope="col">Leaves</th>
          <th scope="col">Arrives</th>
          <th scope="col">Ride</th>
          {showTracks ? <th scope="col">Track</th> : null}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r, i) => {
          const departed = nextIndex === -1 || i < nextIndex;
          const next = i === nextIndex;
          return (
            <Fragment key={`${r.train}-${r.departs}`}>
              {next ? nowRow : null}
              <tr className={cx(departed && s.departed, next && s.next)}>
                <th scope="row">
                  <TrainChip number={r.train} service={r.service} departed={departed} />
                  {next ? <span className="ct-sr">, next train</span> : null}
                </th>
                <td>
                  <span className={s.leaves}>
                    <TimeDisplay time={r.departs} muted={departed} />
                    {!departed ? <DelayTag minutes={r.delayMinutes} compact /> : null}
                  </span>
                </td>
                <td><TimeDisplay time={r.arrives} muted={departed} /></td>
                <td className={s.ride}>{minutesOf(r.arrives) - minutesOf(r.departs)} min</td>
                {showTracks ? (
                  <td>{!departed ? <TrackPill track={r.track} changed={r.trackChangedFrom !== undefined ? { from: r.trackChangedFrom } : undefined} /> : null}</td>
                ) : null}
              </tr>
            </Fragment>
          );
        })}
        {nextIndex === -1 ? nowRow : null}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={cols}><Legend /></td>
        </tr>
      </tfoot>
    </table>
  );
}
