import { Button, ServiceBadge, type Service } from "@caltrip/ui";
import { DayPartStub } from "./DayPartStub";
import { DelayTagStub } from "./DelayTagStub";
import { DepartureRowStub, type DepartureRowStubProps } from "./DepartureRowStub";
import { IconStub } from "./IconStub";
import { StopsDisclosureStub } from "./StopsDisclosureStub";
import { TimeDisplayStub } from "./TimeDisplayStub";
import { TrackPillStub } from "./TrackPillStub";
import s from "./SavedTripStub.module.css";
import { clockMinutes } from "../lib/clock";

// Stub for @caltrip/ui SavedTrip (docs/kit.md › Trains and time): the Now screen hero.
export type SavedTripStubProps = {
  from: string;
  to: string;
  train: string;
  service: Service;
  departs: string;
  arrives: string;
  stops: { name: string; time: string; isYours?: boolean }[];
  track?: string;
  fare: string;
  delayMinutes?: number;
  alsoLeaving: DepartureRowStubProps[];
  onReverse?: () => void;
  onStart?: () => void;
  onRemind?: () => void;
  /** Not in the kit spec: ISO "now" and live age for the DayPart eyebrow and "Leaves in". */
  now: string;
  /** IANA zone `now` is read in ("America/Los_Angeles"). */
  timeZone: string;
  ageSeconds: number;
  /** Not in the kit spec: links so the hero works before (or without) hydration. */
  startHref?: string;
  reverseHref?: string;
  /** Not in the kit spec: the reminder is set (Remind me becomes a pressed toggle). */
  reminded?: boolean;
};

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function SavedTripStub(p: SavedTripStubProps) {
  const leavesIn = mins(p.departs) - clockMinutes(p.now, p.timeZone);
  const reverseLabel = `Reverse: ${p.to} to ${p.from}`;
  return (
    <section className={s.root} aria-labelledby="saved-trip-title">
      <DayPartStub now={p.now} timeZone={p.timeZone} ageSeconds={p.ageSeconds} />
      <div className={s.head}>
        <h1 id="saved-trip-title" className={`ct-text-title ${s.title}`}>
          <span className={s.place}>{p.from}</span> <span aria-hidden="true">→</span><span className="ct-sr"> to </span> <span className={s.place}>{p.to}</span>
        </h1>
        {p.onReverse
          ? <button type="button" className={s.reverse} aria-label={reverseLabel} onClick={p.onReverse}><IconStub name="arrow-swap" size={20} /></button>
          : p.reverseHref ? <a className={s.reverse} href={p.reverseHref} aria-label={reverseLabel}><IconStub name="arrow-swap" size={20} /></a> : null}
      </div>
      <div className={s.inset}>
        <p className={s.trainLine}>
          <ServiceBadge service={p.service} />
          <span className={s.trainNo}>Train {p.train}</span>
          <DelayTagStub minutes={p.delayMinutes} />
        </p>
        <div className={s.times}>
          <div className={s.end}><TimeDisplayStub time={p.departs} size="hero" /><span className={s.station}>{p.from}</span></div>
          <StopsDisclosureStub durationMinutes={mins(p.arrives) - mins(p.departs)} stops={p.stops} />
          <div className={`${s.end} ${s.endRight}`}><TimeDisplayStub time={p.arrives} size="hero" /><span className={s.station}>{p.to}</span></div>
        </div>
        <p className={s.footer}>
          <span className={s.leaves}>Leaves in <strong>{leavesIn} min</strong></span>
          <span className={s.pills}>
            <TrackPillStub track={p.track} />
            <span className={s.fare}><span className="ct-sr">Fare </span>{p.fare}</span>
          </span>
        </p>
      </div>
      <div className={s.actions}>
        <Button variant="primary" href={p.onStart ? undefined : p.startHref} onClick={p.onStart} icon={<IconStub name="arrow-right" size={20} />} iconPosition="end">
          Start this trip
        </Button>
        <Button variant="secondary" onClick={p.onRemind} aria-pressed={p.onRemind ? !!p.reminded : undefined} icon={<IconStub name={p.reminded ? "check" : "bell"} size={20} />}>
          {p.reminded ? "Reminder set" : "Remind me"}
        </Button>
      </div>
      {p.alsoLeaving.length ? (
        <div className={s.also}>
          <h2 className={`ct-text-label ${s.alsoTitle}`}>Also leaving</h2>
          <ul className={s.alsoList}>
            {p.alsoLeaving.map((d) => <li key={d.train}><DepartureRowStub {...d} /></li>)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
