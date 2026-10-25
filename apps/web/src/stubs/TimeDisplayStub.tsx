import s from "./TimeDisplayStub.module.css";
// Stub for @caltrip/ui TimeDisplay (docs/kit.md › Trains and time). `time` is "18:20" (24-hour), rendered 6:20 PM.
export type TimeDisplayStubProps = { time: string; size?: "hero" | "md"; muted?: boolean; className?: string };

export function TimeDisplayStub({ time, size = "md", muted = false, className }: TimeDisplayStubProps) {
  const [h, m] = time.split(":").map(Number);
  return (
    <time dateTime={time} className={[s.root, size === "hero" ? "ct-text-time-hero" : "ct-text-time", muted ? s.muted : "", className].filter(Boolean).join(" ")}>
      {h % 12 || 12}<span className={s.colon}>:</span>{String(m).padStart(2, "0")}<span className={s.meridiem}>{h < 12 ? "AM" : "PM"}</span>
    </time>
  );
}
