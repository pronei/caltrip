import { useId } from "react";
import { ServiceBadge, type Service } from "../ServiceBadge/ServiceBadge";
import { DayPart } from "../DayPart/DayPart";
import { Icon } from "../Icon/Icon";
import { DelayTag } from "../DelayTag/DelayTag";
import { TimeDisplay } from "../TimeDisplay/TimeDisplay";
import { StopsDisclosure, type StopsDisclosureStop } from "../StopsDisclosure/StopsDisclosure";
import { TrackPill } from "../TrackPill/TrackPill";
import { Button } from "../Button/Button";
import { DepartureRow, type DepartureRowProps } from "../DepartureRow/DepartureRow";
import { Provenance, type ProvenanceSource } from "../Provenance/Provenance";
import { cx, minutesOf, minutesSinceMidnight } from "../../lib/format";
import s from "./SavedTrip.module.css";

export type SavedTripProps = {
  from: string;
  to: string;
  train: string | number;
  service: Service;
  /** "HH:MM" scheduled departure and arrival. */
  departs: string;
  arrives: string;
  /** Stops after the origin, ending with the rider's stop (`isYours`). */
  stops: StopsDisclosureStop[];
  /** Live track, if inside the live window. */
  track?: string | number;
  trackChangedFrom?: string | number;
  /** Fare as printed: "$8.50". */
  fare: string;
  /** Live delay; 0 shows "On time". */
  delayMinutes?: number;
  /** The clock: drives the DayPart word and "Leaves in 23 min". */
  now: Date;
  /** IANA zone the clock is read in; defaults to the line's, America/Los_Angeles. */
  timeZone?: string;
  /** Age of live data for the LiveDot; omit for schedule only. */
  ageSeconds?: number;
  /** The next few trains on the same trip. */
  alsoLeaving?: DepartureRowProps[];
  /** Adds a Provenance line at the foot of the card. */
  source?: ProvenanceSource;
  onReverse?: () => void;
  onStart?: () => void;
  onRemind?: () => void;
  className?: string;
};

/** The Now screen hero: the rider's saved trip with the next train, its times and stops, two actions and what else is leaving. */
export function SavedTrip(props: SavedTripProps) {
  const { from, to, train, service, departs, arrives, stops, track, trackChangedFrom, fare, delayMinutes, now, timeZone, ageSeconds, alsoLeaving = [], source, onReverse, onStart, onRemind, className } = props;
  const headingId = useId();
  const nowMin = minutesSinceMidnight(now, timeZone);
  const leavesIn = Math.max(0, minutesOf(departs) + Math.max(0, delayMinutes ?? 0) - nowMin);
  return (
    <section className={cx(s.root, className)} aria-labelledby={headingId}>
      <DayPart now={now} timeZone={timeZone} ageSeconds={ageSeconds} />
      <div className={s.head}>
        <h1 id={headingId} className={s.title}>
          <span className={s.place}>{from}</span><span className={s.arrow}><Icon name="arrow-right" size={20} /></span><span className="ct-sr"> to </span><wbr /><span className={s.place}>{to}</span>
        </h1>
        <button type="button" className={s.reverse} aria-label={`Reverse trip: ${to} to ${from}`} onClick={onReverse}>
          <Icon name="arrow-swap" size={20} />
        </button>
      </div>

      <div className={s.inset}>
        <p className={s.trainLine}>
          <ServiceBadge service={service} />
          <span className={s.trainNo}>Train {train}</span>
          <DelayTag minutes={delayMinutes} />
        </p>
        <div className={s.leg}>
          <p className={s.stopRow}><TimeDisplay time={departs} size="hero" /><span className={s.station}>{from}</span></p>
          <StopsDisclosure durationMinutes={minutesOf(arrives) - minutesOf(departs)} stops={stops} />
          <p className={s.stopRow}><TimeDisplay time={arrives} size="hero" /><span className={s.station}>{to}</span></p>
        </div>
        <p className={s.footer}>
          <span className={s.leaves}>{leavesIn < 1 ? <strong>Leaving now</strong> : <>Leaves in <strong>{leavesIn} min</strong></>}</span>
          <TrackPill track={track} changed={trackChangedFrom !== undefined ? { from: trackChangedFrom } : undefined} />
          <span className={s.fare}><span className="ct-sr">Fare </span>{fare}</span>
        </p>
      </div>

      <div className={s.actions}>
        <Button variant="primary" icon={<Icon name="arrow-right" size={20} />} iconPosition="end" onClick={onStart}>Start this trip</Button>
        <Button variant="secondary" icon={<Icon name="bell" size={20} />} onClick={onRemind}>Remind me</Button>
      </div>

      {alsoLeaving.length ? (
        <div className={s.also}>
          <h2 className={s.alsoTitle}>Also leaving</h2>
          <ul className={s.alsoList}>
            {alsoLeaving.map((r) => <li key={`${r.train}-${r.departs}`}><DepartureRow {...r} /></li>)}
          </ul>
        </div>
      ) : null}
      {source ? <Provenance source={source} className={s.provenance} /> : null}
    </section>
  );
}
