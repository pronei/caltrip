import { useId, type ReactNode } from "react";
import { ServiceBadge, type Service } from "../ServiceBadge/ServiceBadge";
import { DayPart } from "../DayPart/DayPart";
import { Icon } from "../Icon/Icon";
import { DelayTag } from "../DelayTag/DelayTag";
import { TimeDisplay } from "../TimeDisplay/TimeDisplay";
import { StopsDisclosure, type StopsDisclosureStop } from "../StopsDisclosure/StopsDisclosure";
import { TrackPill } from "../TrackPill/TrackPill";
import { Button } from "../Button/Button";
import { RemindButton, RemindNote, type RemindButtonProps, type RemindNoteProps } from "../RemindButton/RemindButton";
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
  /** Beside the eyebrow: Sources, the live mark with its age and its card. */
  live?: ReactNode;
  /** The next few trains on the same trip. */
  alsoLeaving?: DepartureRowProps[];
  /** A class on the "Also leaving" block, so a page can hide it where another list beside the card already shows those trains (Now from 960px). */
  alsoLeavingClassName?: string;
  /** Adds a Provenance line at the foot of the card. */
  source?: ProvenanceSource;
  /** That line's sentence. Without `source` it stands alone, on a card whose Sources says the rest. */
  sourceDetail?: string;
  /** Replace the DayPart eyebrow: "Last train tonight", "First train this morning". */
  eyebrow?: string;
  /** A sand strip under the title for what the rider must know before anything else (the last train, when service resumes). */
  notice?: ReactNode;
  onReverse?: () => void;
  onStart?: () => void;
  /** Remind me: the button beside Start this trip and, with `note`, the line under both. Replaces `onRemind` and `reminded`. */
  remind?: { button: RemindButtonProps; note?: RemindNoteProps };
  /** @deprecated Use `remind`. Ignored when `remind` is given. */
  onRemind?: () => void;
  /** Links used when there is no handler, so the hero works before (or without) hydration. */
  reverseHref?: string;
  startHref?: string;
  /** A reminder is set: Remind me becomes a pressed toggle reading "Reminder set". @deprecated Use `remind`. Ignored when `remind` is given. */
  reminded?: boolean;
  className?: string;
};

/** The Now screen hero: the rider's saved trip with the next train, its times and stops, two actions and what else is leaving. */
export function SavedTrip(props: SavedTripProps) {
  const { from, to, train, service, departs, arrives, stops, track, trackChangedFrom, fare, delayMinutes, now, timeZone, live, alsoLeaving = [], alsoLeavingClassName, source, sourceDetail, eyebrow, notice, onReverse, onStart, remind, onRemind, reverseHref, startHref, reminded, className } = props;
  const headingId = useId();
  const nowMin = minutesSinceMidnight(now, timeZone);
  // The clock wraps at midnight but GTFS times don't ("24:05"); a train more than 12 h "ago" is tomorrow's.
  let leavesIn = (minutesOf(departs) % 1440) + Math.max(0, delayMinutes ?? 0) - nowMin;
  if (leavesIn < -720) leavesIn += 1440;
  leavesIn = Math.max(0, leavesIn);
  const reverseLabel = `Reverse trip: ${to} to ${from}`;
  return (
    <section className={cx(s.root, className)} aria-labelledby={headingId}>
      <DayPart now={now} timeZone={timeZone} live={live} label={eyebrow} />
      <div className={s.head}>
        <h1 id={headingId} className={s.title}>
          <span className={s.place}>{from}</span><span className={s.arrow}><Icon name="arrow-right" size={20} /></span><span className="ct-sr"> to </span><wbr /><span className={s.place}>{to}</span>
        </h1>
        {!onReverse && reverseHref ? (
          <a className={s.reverse} href={reverseHref} aria-label={reverseLabel}><Icon name="arrow-swap" size={20} /></a>
        ) : (
          <button type="button" className={s.reverse} aria-label={reverseLabel} onClick={onReverse}><Icon name="arrow-swap" size={20} /></button>
        )}
      </div>
      {notice ? <p className={s.notice}>{notice}</p> : null}

      {/* In the order they are read. On a card at least 520px wide the stylesheet sets the two stops on one row. */}
      <p className={s.trainLine} data-part="train">
        <ServiceBadge service={service} />
        <span className={s.trainNo}>Train {train}</span>
        <DelayTag minutes={delayMinutes} />
      </p>
      <p className={cx(s.stopRow, s.from)} data-part="from"><TimeDisplay time={departs} size="hero" /><span className={s.station}>{from}</span></p>
      <div className={s.stops} data-part="stops"><StopsDisclosure durationMinutes={minutesOf(arrives) - minutesOf(departs)} stops={stops} /></div>
      <p className={cx(s.stopRow, s.to)} data-part="to"><TimeDisplay time={arrives} size="hero" /><span className={s.station}>{to}</span></p>
      <p className={s.footer} data-part="leaves">
        <span className={s.leaves}>{leavesIn < 1 ? <strong>Leaving now</strong> : <>Leaves in <strong>{leavesIn < 60 ? `${leavesIn} min` : `${Math.floor(leavesIn / 60)} h ${leavesIn % 60} min`}</strong></>}</span>
        <TrackPill track={track} changed={trackChangedFrom !== undefined ? { from: trackChangedFrom } : undefined} />
        <span className={s.fare}><span className="ct-sr">Fare </span>{fare}</span>
      </p>

      <div>
        <div className={s.actions}>
          {!onStart && startHref
            ? <Button variant="primary" icon={<Icon name="arrow-right" size={20} />} iconPosition="end" href={startHref}>Start this trip</Button>
            : <Button variant="primary" icon={<Icon name="arrow-right" size={20} />} iconPosition="end" onClick={onStart}>Start this trip</Button>}
          {remind ? <RemindButton {...remind.button} /> : (
            <Button variant="secondary" icon={<Icon name={reminded ? "check" : "bell"} size={20} />} onClick={onRemind} aria-pressed={reminded === undefined ? undefined : reminded}>
              {reminded ? "Reminder set" : "Remind me"}
            </Button>
          )}
        </div>
        {remind?.note ? <RemindNote {...remind.note} /> : null}
      </div>

      {alsoLeaving.length ? (
        <div className={cx(s.also, alsoLeavingClassName)}>
          <h2 className={cx("ct-text-label", s.alsoTitle)}>Also leaving</h2>
          <ul className={s.alsoList}>
            {alsoLeaving.map((r) => <li key={`${r.train}-${r.departs}`}><DepartureRow {...r} /></li>)}
          </ul>
        </div>
      ) : null}
      {source || sourceDetail ? <Provenance source={source} detail={sourceDetail} className={s.provenance} /> : null}
    </section>
  );
}
