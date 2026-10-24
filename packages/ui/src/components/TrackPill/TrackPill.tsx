import { cx } from "../../lib/format";
import s from "./TrackPill.module.css";

export type TrackPillProps = {
  /** Track number from the live feed. Absent outside the live window: then nothing renders. */
  track?: string | number;
  /** The track moved: renders in sand, shows the old number struck through, and says so to screen readers. */
  changed?: { from: string | number };
  className?: string;
};

/** "Trk 6" in a small mono pill; sand with the old number struck through when the track has changed. */
export function TrackPill({ track, changed, className }: TrackPillProps) {
  if (track === undefined || track === null || track === "") return null;
  return (
    <span className={cx(s.root, changed && s.changed, className)}>
      <span aria-hidden="true">
        Trk {changed ? <s className={s.was}>{changed.from}</s> : null}{changed ? " " : null}{track}
      </span>
      <span className="ct-sr">Track {track}{changed ? `, moved from track ${changed.from}` : ""}</span>
    </span>
  );
}
