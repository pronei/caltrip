import { cx, formatClock, toHHMM } from "../../lib/format";
import s from "./OfflineBanner.module.css";

export type OfflineBannerProps = {
  /** Show the strip. The status region stays mounted either way so the change is announced. */
  offline: boolean;
  /** Date of the timetable saved on the device: "timetable from Tue 22". */
  timetableFrom?: Date;
  /** When live times last arrived: "last live times 5:57 PM". */
  lastLiveAt?: Date;
  /** Replace the generated sentence. */
  text?: string;
  className?: string;
};

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });

/** "Offline · timetable from Tue 22, last live times 5:57 PM": a thin sand strip under the header. */
export function OfflineBanner({ offline, timetableFrom, lastLiveAt, text, className }: OfflineBannerProps) {
  const parts = [
    timetableFrom ? `timetable from ${DAY.format(timetableFrom)} ${timetableFrom.getDate()}` : null,
    lastLiveAt ? `last live times ${formatClock(toHHMM(lastLiveAt))}` : null,
  ].filter(Boolean);
  const sentence = text ?? (parts.length ? parts.join(", ") : "showing the saved timetable");
  return (
    <div className={cx(s.region, className)} role="status">
      {offline ? (
        <p className={cx(s.root, "ct-motion")}>
          <strong className={s.lead}>Offline</strong>
          <span aria-hidden="true"> · </span>
          <span className="ct-sr">, </span>
          {sentence}
        </p>
      ) : null}
    </div>
  );
}
