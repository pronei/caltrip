import { cx, splitClock } from "../../lib/format";
import { useRoll } from "../../lib/motion";
import s from "./TimeDisplay.module.css";

export type TimeDisplayProps = {
  /** 24-hour "HH:MM" from the schedule or the live feed: "18:20" renders 6:20 PM. */
  time: string;
  /** `hero` = time-hero 34px (the Now card), `md` = time 16px (rows, tables). */
  size?: "hero" | "md";
  /** ink-3 instead of ink: departed trains, scheduled time under a live one. */
  muted?: boolean;
  className?: string;
};

/** A clock time in tabular mono with a smaller meridiem: 6:20 PM. Never shows seconds. */
export function TimeDisplay({ time, size = "md", muted = false, className }: TimeDisplayProps) {
  const { clock, meridiem } = splitClock(time);
  const [hours, minutes] = clock.split(":");
  // A changed time slides 8px: down-to-up when it moves later, the other way when earlier.
  const ref = useRoll<HTMLTimeElement>(time);
  return (
    <time ref={ref} className={cx(s.root, s[size], muted && s.muted, className)} dateTime={time.length === 5 ? time : undefined}>
      {hours}<span className={s.colon}>:</span>{minutes}<span className={s.meridiem}><span className="ct-sr"> </span>{meridiem}</span>
    </time>
  );
}
