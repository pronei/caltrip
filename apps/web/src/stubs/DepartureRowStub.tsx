import { ServiceBadge, TrainChip, type Service } from "@caltrip/ui";
import { TimeDisplayStub } from "./TimeDisplayStub";
import { DelayTagStub } from "./DelayTagStub";
import { TrackPillStub } from "./TrackPillStub";
import s from "./DepartureRowStub.module.css";

// Stub for @caltrip/ui DepartureRow (docs/kit.md › Trains and time).
export type DepartureRowStubProps = {
  train: string;
  service: Service;
  departs: string;
  arrives?: string;
  delayMinutes?: number;
  track?: string;
  trackChangedFrom?: string;
  boarding?: boolean;
  departed?: boolean;
  href?: string;
  label?: "chip" | "badge";
  /** Not in the kit spec: the destination name printed before the arrival time ("Palo Alto", "San Francisco"). */
  destination?: string;
  /** Not in the kit spec: minutes until departure for the trailing "in 25 min". */
  untilMinutes?: number;
  /** Not in the kit spec: says "track soon" when the live window has no track yet. */
  trackPending?: boolean;
  className?: string;
};

export function DepartureRowStub(p: DepartureRowStubProps) {
  const { label = "chip", departed = false, boarding = false } = p;
  const cls = [s.root, boarding ? s.boarding : "", departed ? s.departed : "", p.className].filter(Boolean).join(" ");
  const trailing = departed ? "Left" : boarding ? "Boarding" : p.untilMinutes !== undefined ? (p.untilMinutes <= 0 ? "Now" : `in ${p.untilMinutes} min`) : null;
  const body = (
    <>
      <span className={s.lead}>
        {label === "chip"
          ? <TrainChip number={p.train} service={p.service} departed={departed} />
          : <><ServiceBadge service={p.service} departed={departed} /><span className={s.number}><span className="ct-sr">Train </span>{p.train}</span></>}
      </span>
      <span className={s.main}>
        <span className={s.line}>
          <TimeDisplayStub time={p.departs} muted={departed} />
          {!departed ? <DelayTagStub minutes={p.delayMinutes} /> : null}
          {!departed ? <TrackPillStub track={p.track} changed={p.trackChangedFrom ? { from: p.trackChangedFrom } : undefined} /> : null}
          {p.trackChangedFrom && p.track && !departed ? <span className={s.moved} aria-hidden="true">moved from {p.trackChangedFrom}</span> : null}
          {p.trackPending && !p.track && !departed ? <span className={s.pending}>track soon</span> : null}
        </span>
        {p.destination || p.arrives ? (
          <span className={s.dest}>
            {p.destination ?? ""}{p.arrives ? <>{p.destination ? " " : "arrives "}<span className={s.mono}>{fmt(p.arrives)}</span></> : null}
          </span>
        ) : null}
      </span>
      {trailing ? <span className={s.trailing}>{trailing}</span> : null}
    </>
  );
  return p.href ? <a href={p.href} className={cls}>{body}</a> : <div className={cls}>{body}</div>;
}

function fmt(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
