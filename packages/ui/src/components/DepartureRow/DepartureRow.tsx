import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { cx } from "../../lib/format";
import { beat, useRoll } from "../../lib/motion";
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
  /** Which way the train runs; only steers the slide when the row becomes Departed. The route mark draws San Francisco on the left, so southbound moves right. */
  direction?: "nb" | "sb";
  /** The whole row becomes one link. */
  href?: string;
  className?: string;
};

/** One train on a board or in the Now screen's "Also leaving": chip, time with delay and track, destination, minutes until. */
export function DepartureRow(props: DepartureRowProps) {
  const { train, service, departs, arrives, destination, minutesUntil, delayMinutes, track, trackChangedFrom, trackSoon = false, boarding = false, departed = false, label = "chip", direction, href, className } = props;
  const phase = departed ? "departed" : boarding || (minutesUntil !== undefined && minutesUntil < 2) ? "boarding" : minutesUntil !== undefined && minutesUntil <= 10 ? "soon" : "calm";
  const rootRef = useRef<HTMLElement>(null);
  // Boarding rows pulse their chips on the page's shared beat.
  useEffect(() => {
    if (phase === "boarding" && rootRef.current) beat(rootRef.current);
  }, [phase]);
  const shortMin = minutesUntil !== undefined && !departed && !boarding && minutesUntil >= 1 && minutesUntil < 60 ? Math.round(minutesUntil) : undefined;
  // The minutes figure rolls only in the last ten minutes; further out a changing number is noise.
  const figureRef = useRoll<HTMLSpanElement>(phase === "soon" ? shortMin : undefined);
  const trailing = departed ? "Departed" : boarding ? "Boarding" : minutesUntil !== undefined ? (minutesUntil < 1 ? "Now" : shortMin !== undefined ? <>in <span ref={figureRef} className={s.figure}>{shortMin}</span> min</> : `in ${Math.floor(minutesUntil / 60)} h ${Math.round(minutesUntil % 60)} min`) : null;
  // Departed arrives only when the row becomes departed while mounted; a row rendered departed stays still.
  const [seenDeparted, setSeenDeparted] = useState(departed);
  const [justDeparted, setJustDeparted] = useState(false);
  if (seenDeparted !== departed) {
    setSeenDeparted(departed);
    setJustDeparted(departed);
  }
  const departStyle = justDeparted ? ({ "--ct-from-x": direction === "sb" ? "-8px" : direction === "nb" ? "8px" : "0", "--ct-from-y": direction ? "0" : "8px" } as CSSProperties) : undefined;
  const content = (
    <>
      <span className={s.lead} data-vt="chip">
        {label === "chip" ? (
          <TrainChip number={train} service={service} departed={departed} signal={phase === "boarding"} />
        ) : (
          <>
            <ServiceBadge service={service} departed={departed} />
            <span className={s.trainNo}><span className="ct-sr">train </span>{train}</span>
          </>
        )}
      </span>
      <span className={s.main}>
        <span className={s.line1}>
          <span className={s.time} data-vt="time"><TimeDisplay time={departs} muted={departed} /></span>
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
      {trailing ? <span className={cx(s.trailing, justDeparted && "ct-arrive")} style={departStyle}>{trailing}</span> : null}
    </>
  );
  const cls = cx(s.root, boarding && !departed && s.boarding, departed && s.departed, href && s.link, className);
  return href ? (
    <a ref={rootRef as Ref<HTMLAnchorElement>} href={href} className={cls} data-phase={phase}>{content}</a>
  ) : (
    <div ref={rootRef as Ref<HTMLDivElement>} className={cls} data-phase={phase}>{content}</div>
  );
}
