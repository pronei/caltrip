import { cx } from "../../lib/format";
import { ServiceBadge, type Service } from "../ServiceBadge/ServiceBadge";
import { TrainChip } from "../TrainChip/TrainChip";
import { TimeDisplay } from "../TimeDisplay/TimeDisplay";
import { DelayTag } from "../DelayTag/DelayTag";
import { TrackPill } from "../TrackPill/TrackPill";
import s from "./DepartureRow.module.css";

export type DepartureRowProps = {
  /** Train number: 526. */
  train: string | number;
  service: Service;
  /** "HH:MM" 24-hour departure. */
  departs: string;
  /** "HH:MM" arrival at the rider's destination; shown as "arr. 6:59 PM". */
  arrives?: string;
  /** Where the train is going, shown when there is no `arrives` (station boards). */
  destination?: string;
  /** Minutes until departure: "in 25 min". */
  minutesUntil?: number;
  /** Live delay in minutes; 0 shows "On time". */
  delayMinutes?: number;
  /** Live track. */
  track?: string | number;
  /** The track this train moved from. */
  trackChangedFrom?: string | number;
  /** The trip is in the live feed but has no track yet: a dashed "track soon" pill where the TrackPill will go. */
  trackSoon?: boolean;
  /** Doors open now: tinted row, bold text, "Boarding" in place of the countdown. */
  boarding?: boolean;
  /** Already left: ink-3 text, grey chip, "Departed". */
  departed?: boolean;
  /** Lead with a TrainChip (default, boards and lists) or a ServiceBadge (where the word fits). */
  label?: "chip" | "badge";
  /** The whole row becomes one link. */
  href?: string;
  className?: string;
};

/** One train on a board or in the Now screen's "Also leaving": chip, time with delay and track, destination, minutes until. */
export function DepartureRow(props: DepartureRowProps) {
  const { train, service, departs, arrives, destination, minutesUntil, delayMinutes, track, trackChangedFrom, trackSoon = false, boarding = false, departed = false, label = "chip", href, className } = props;
  const trailing = departed ? "Departed" : boarding ? "Boarding" : minutesUntil !== undefined ? (minutesUntil < 1 ? "Now" : minutesUntil < 60 ? `in ${Math.round(minutesUntil)} min` : `in ${Math.floor(minutesUntil / 60)} h ${Math.round(minutesUntil % 60)} min`) : null;
  const content = (
    <>
      <span className={s.lead}>
        {label === "chip" ? (
          <TrainChip number={train} service={service} departed={departed} />
        ) : (
          <>
            <ServiceBadge service={service} departed={departed} />
            <span className={s.trainNo}><span className="ct-sr">train </span>{train}</span>
          </>
        )}
      </span>
      <span className={s.main}>
        <span className={s.line1}>
          <TimeDisplay time={departs} muted={departed} />
          {!departed ? <DelayTag minutes={delayMinutes} /> : null}
          {!departed ? <TrackPill track={track} changed={trackChangedFrom !== undefined ? { from: trackChangedFrom } : undefined} /> : null}
          {!departed && trackSoon && (track === undefined || track === "") ? <span className={s.trackSoon}>track soon</span> : null}
        </span>
        {arrives ? (
          <span className={s.line2}>arr. <TimeDisplay time={arrives} muted /></span>
        ) : destination ? (
          <span className={s.line2}>to {destination}</span>
        ) : null}
      </span>
      {trailing ? <span className={s.trailing}>{trailing}</span> : null}
    </>
  );
  const cls = cx(s.root, boarding && !departed && s.boarding, departed && s.departed, href && s.link, className);
  return href ? <a href={href} className={cls}>{content}</a> : <div className={cls}>{content}</div>;
}
