import type { CSSProperties } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { clockParts, cx, formatClock, minutesOf } from "../../lib/format";
import s from "./Cadence.module.css";

export type CadenceDeparture = { time: string; service: Service };
export type CadenceProps = {
  now: Date;
  /** IANA zone the clock is read in; defaults to the line's, America/Los_Angeles. */
  timeZone?: string;
  /** Upcoming departures, "HH:MM" 24-hour. Ones before `now` or past the window are ignored. */
  departures: CadenceDeparture[];
  /** Width of the strip in minutes from now. Default 60. */
  windowMinutes?: number;
  /** Override the generated label. */
  label?: string;
  /** Draw the key under the strip: what a tick is, the three service marks and the now mark. */
  legend?: boolean;
  className?: string;
};

export type CadenceKeyProps = {
  /** Expose the key to assistive tech (inside an InfoTip, say). Off by default: the strip's label carries the meaning. */
  announce?: boolean;
  className?: string;
};

/** The Cadence's key: a tick is a train leaving, coloured by service, and the bar at the left is now. */
export function CadenceKey({ announce = false, className }: CadenceKeyProps) {
  return (
    <ul className={cx(s.key, className)} aria-hidden={announce ? undefined : true}>
      <li className={s.keyLead}>Each tick is a train leaving in the next hour:</li>
      <li><span className={cx(s.keyTick, s.express)} />Express</li>
      <li><span className={cx(s.keyTick, s.limited)} />Limited</li>
      <li><span className={cx(s.keyTick, s.local)} />Local</li>
      <li><span className={s.keyNow} />Now, at the left</li>
    </ul>
  );
}

/** "every 15 min" when the gaps are even (within a minute), otherwise "next 6:20, 6:25, 6:48". */
export function cadenceLabel(times: string[]): string {
  if (times.length === 0) return "No trains in the next hour";
  const mins = times.map(minutesOf);
  const gaps = mins.slice(1).map((m, i) => m - mins[i]);
  if (gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) <= 1) return `every ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} min`;
  return `next ${times.slice(0, 3).map((t) => formatClock(t).replace(/ (AM|PM)$/, "")).join(", ")}`;
}

/** Departures over the next hour as ticks on a time strip, now at the left, with a label that carries the meaning. */
export function Cadence({ now, timeZone, departures, windowMinutes = 60, label, legend = false, className }: CadenceProps) {
  const { hours, minutes, seconds } = clockParts(now, timeZone);
  const nowMin = hours * 60 + minutes + seconds / 60;
  const upcoming = departures
    .map((d) => ({ ...d, at: minutesOf(d.time) - nowMin }))
    .filter((d) => d.at >= 0 && d.at <= windowMinutes)
    .sort((a, b) => a.at - b.at);
  const strip = (
    <div className={cx(s.root, legend ? undefined : className)}>
      <span className={s.strip} aria-hidden="true">
        <span className={s.now} />
        {upcoming.map((d) => (
          <span key={d.time + d.service} className={cx(s.tick, s[d.service])} style={{ "--ct-cad-x": d.at / windowMinutes } as CSSProperties} />
        ))}
      </span>
      <span className={s.label}>{label ?? cadenceLabel(upcoming.map((d) => d.time))}</span>
    </div>
  );
  if (!legend) return strip;
  return (
    <div className={cx(s.withKey, className)}>
      {strip}
      <CadenceKey />
    </div>
  );
}
