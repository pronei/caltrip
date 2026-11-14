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
  /** The train's own page; the chip becomes a link (never underlined). */
  href?: string;
};
export type TimetableProps = {
  rows: TimetableRow[];
  /** Splits departed rows from upcoming ones and places the now line. Leave it out for another day's timetable (no now line, nothing departed). */
  now?: Date;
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
  const nowMin = now ? minutesSinceMidnight(now, timeZone) : -1;
  const sorted = [...rows].sort((a, b) => minutesOf(a.departs) - minutesOf(b.departs));
  const nextIndex = now ? sorted.findIndex((r) => minutesOf(r.departs) >= nowMin) : -2;
  const cols = showTracks ? 5 : 4;
  const nowRow = (
    <tr className={s.nowRow}>
      <td colSpan={cols}>
        <span className={cx(s.nowLine, "ct-motion", "ct-draw")} aria-hidden="true" />
        <span className={s.nowLabel}>{now ? formatClock(toHHMM(now, timeZone)) : ""} · now</span>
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
          const departed = nextIndex === -1 || (nextIndex >= 0 && i < nextIndex);
          const next = i === nextIndex;
          return (
            <Fragment key={`${r.train}-${r.departs}`}>
              {next ? nowRow : null}
              <tr className={cx(departed && s.departed, next && s.next)} data-service={r.service}>
                <th scope="row">
                  {r.href
                    ? <a className={s.chipLink} href={r.href}><TrainChip number={r.train} service={r.service} departed={departed} /><span className="ct-sr">, train page</span></a>
                    : <TrainChip number={r.train} service={r.service} departed={departed} />}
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
