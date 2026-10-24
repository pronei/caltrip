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
  className?: string;
};

/** "every 15 min" when the gaps are even (within a minute), otherwise "next 6:20, 6:25, 6:48". */
export function cadenceLabel(times: string[]): string {
  if (times.length === 0) return "No trains in the next hour";
  const mins = times.map(minutesOf);
  const gaps = mins.slice(1).map((m, i) => m - mins[i]);
  if (gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) <= 1) return `every ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} min`;
  return `next ${times.slice(0, 3).map((t) => formatClock(t).replace(/ (AM|PM)$/, "")).join(", ")}`;
}

/** Departures over the next hour as ticks on a time strip, now at the left, with a label that carries the meaning. */
export function Cadence({ now, timeZone, departures, windowMinutes = 60, label, className }: CadenceProps) {
  const { hours, minutes, seconds } = clockParts(now, timeZone);
  const nowMin = hours * 60 + minutes + seconds / 60;
  const upcoming = departures
    .map((d) => ({ ...d, at: minutesOf(d.time) - nowMin }))
    .filter((d) => d.at >= 0 && d.at <= windowMinutes)
    .sort((a, b) => a.at - b.at);
  return (
    <div className={cx(s.root, className)}>
      <span className={s.strip} aria-hidden="true">
        <span className={s.now} />
        {upcoming.map((d) => (
          <span key={d.time + d.service} className={cx(s.tick, s[d.service])} style={{ "--ct-cad-x": d.at / windowMinutes } as CSSProperties} />
        ))}
      </span>
      <span className={s.label}>{label ?? cadenceLabel(upcoming.map((d) => d.time))}</span>
    </div>
  );
}
