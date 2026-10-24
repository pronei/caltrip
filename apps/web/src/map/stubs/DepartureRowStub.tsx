// Stub of the kit's DepartureRow, with the TimeDisplay, DelayTag and TrackPill it is made of (docs/kit.md › Trains
// and time; thread/kit has the same props), until the kit merges; then import them from "@caltrip/ui".
import { TrainChip } from "@caltrip/ui";
import type { Service } from "../data/types";
import { cx, splitClock } from "../format";
import s from "./DepartureRowStub.module.css";

export type DepartureRowStubProps = {
  train: string;
  service: Service;
  /** "18:20", 24-hour. */
  departs: string;
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  boarding?: boolean;
  departed?: boolean;
  destination?: string;
  minutesUntil?: number;
  href?: string;
  className?: string;
};

export function TimeDisplayStub({ time, muted }: { time: string; muted?: boolean }) {
  const { clock, meridiem } = splitClock(time);
  return (
    <span className={cx(s.time, muted && s.muted)}>
      {clock}
      <span className={s.meridiem}>{meridiem}</span>
    </span>
  );
}

export function TrackPillStub({ track, changed }: { track?: string | number; changed?: { from: string | number } }) {
  if (track === undefined || track === "") return null;
  return (
    <span className={cx(s.track, changed && s.changed)}>
      Trk {track}
      {changed ? <span className="ct-sr">, moved from track {changed.from}</span> : null}
    </span>
  );
}

export function DelayTagStub({ minutes }: { minutes?: number }) {
  if (!minutes) return null;
  return (
    <span className={s.delay}>
      +{minutes}
      <span className="ct-sr"> minutes late</span>
    </span>
  );
}

export function DepartureRowStub(p: DepartureRowStubProps) {
  const when = p.departed ? "Left" : p.boarding ? "Boarding" : p.minutesUntil !== undefined ? `in ${p.minutesUntil} min` : "";
  const body = (
    <>
      <TrainChip number={p.train} service={p.service} departed={p.departed} />
      <span className={s.main}>
        <span className={s.line}>
          <TimeDisplayStub time={p.departs} muted={p.departed} />
          <DelayTagStub minutes={p.delayMinutes} />
          <TrackPillStub track={p.track} changed={p.trackChangedFrom ? { from: p.trackChangedFrom } : undefined} />
        </span>
        {p.destination ? <span className={s.destination}>to {p.destination}</span> : null}
      </span>
      {when ? <span className={cx(s.when, p.boarding && s.boardingWord)}>{when}</span> : null}
    </>
  );
  const cls = cx(s.root, p.boarding && s.boarding, p.departed && s.departed, p.className);
  return p.href ? (
    <a className={cx(cls, s.link)} href={p.href}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
