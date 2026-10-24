import s from "./TrackPillStub.module.css";
// Stub for @caltrip/ui TrackPill (docs/kit.md › Trains and time). Shows nothing without a track.
export type TrackPillStubProps = { track?: string | number; changed?: { from: string }; className?: string };

export function TrackPillStub({ track, changed, className }: TrackPillStubProps) {
  if (track === undefined || track === "") return null;
  return (
    <span className={[s.root, changed ? s.changed : "", className].filter(Boolean).join(" ")}>
      <span aria-hidden="true">Trk</span><span className="ct-sr">Track</span> {track}
      {changed ? <span className="ct-sr">, moved from track {changed.from}</span> : null}
    </span>
  );
}
