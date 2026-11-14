import { cx, formatClock, toHHMM } from "../../lib/format";
import s from "./OfflineBanner.module.css";

export type OfflineBannerProps = {
  /** Show the strip. The status region stays mounted either way so the change is announced. */
  offline: boolean;
  /** When the timetable was saved on the device: "timetable saved Tue 22". */
  timetableFrom?: Date;
  /** When the live times on the page were published: "live times as of 5:57 PM". */
  lastLiveAt?: Date;
  /** Replace the generated sentence. */
  text?: string;
  className?: string;
};

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });

/** "Offline · timetable saved Tue 22, live times as of 5:57 PM": a thin sand strip under the header. */
export function OfflineBanner({ offline, timetableFrom, lastLiveAt, text, className }: OfflineBannerProps) {
  const parts = [
    timetableFrom ? `timetable saved ${DAY.format(timetableFrom)} ${timetableFrom.getDate()}` : null,
    lastLiveAt ? `live times as of ${formatClock(toHHMM(lastLiveAt))}` : null,
  ].filter(Boolean);
  const sentence = text ?? (parts.length ? parts.join(", ") : "showing what's saved on this device");
  return (
    <div className={cx(s.region, className)} role="status">
      {offline ? (
        <p className={cx(s.root, "ct-motion", "ct-arrive")}>
          <strong className={s.lead}>Offline</strong>
          <span aria-hidden="true"> · </span>
          <span className="ct-sr">, </span>
          {sentence}
        </p>
      ) : null}
    </div>
  );
}
