import { useEffect, useRef } from "react";
import { cx } from "../../lib/format";
import { beat } from "../../lib/motion";
import s from "./LiveMark.module.css";

/**
 * What the numbers beside the mark are: `live`; `partly` (the times are live, another source on the screen is late);
 * `stale`; `timetable` (no live data); `offline` (the last copy this device kept); `illustrative` (a recording or a fixture).
 */
export type LiveState = "live" | "partly" | "stale" | "timetable" | "offline" | "illustrative";

export type LiveMarkProps = {
  state: LiveState;
  /** Drawn on whole pixels at 8, 10, 12 and 16; any other size scales the 12px drawing. */
  size?: number;
  /** No pulse and no arrival: the marks inside the sources card, which show the rails run on, as reduced motion does. */
  still?: boolean;
  className?: string;
};

/** Per size: the rails' thickness, the train's radius, a broken rail (piece, gap), the dots (dot, gap) and the still twin's reach. */
const GRID: Record<number, [rail: number, train: number, piece: number, gap: number, dot: number, space: number, reach: number]> = {
  8: [1, 2, 3, 2, 2, 1, 3],
  10: [1, 3, 3, 4, 2, 2, 4],
  12: [2, 3, 4, 4, 2, 3, 4],
  16: [2, 4, 5, 6, 4, 2, 6],
};

/** A train on the track: two rails and a train between them, whose shape says whether the numbers beside it are live. */
export function LiveMark({ state, size = 12, still, className }: LiveMarkProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const g = GRID[size] ? size : 12;
  const [r, lamp, piece, gap, dot, space, reach] = GRID[g]!;
  const runs = state === "live" || state === "partly";
  // Every mark on a page pulses on one beat: phase-lock on mount and whenever the rails start running.
  useEffect(() => {
    if (runs && !still && ref.current) beat(ref.current);
  }, [runs, still]);
  const rail = (x: number, w: number, low: boolean, cls?: string) => (
    <rect key={`${x} ${cls}`} className={cx(low && s.low, cls)} x={x} y={low ? g - r : 0} width={w} height={r} />
  );
  const bar = (x: number) => <rect key={`bar ${x}`} className={still ? undefined : "ct-fade"} x={x} y={0} width={r} height={g} />;
  /** One rail: whole, in dots, or (the lower one, partly stale) broken. Whole ones run on while data is live. */
  const track = (low: boolean) => {
    if (state === "illustrative") return [0, 1, 2].map((i) => rail(i * (dot + space), dot, low));
    if (low && state === "partly") return [rail(0, piece, low), rail(piece + gap, piece, low)];
    return [
      runs && !still ? rail(0, g, low, cx(s.run, "ct-signal-run")) : null,
      runs ? rail(-reach, reach, low, s.reach) : null,
      runs ? rail(g, reach, low, s.reach) : null,
      rail(0, g, low),
    ];
  };
  return (
    <span ref={ref} className={cx(s.root, s[state], still && s.still, "ct-motion", className)} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${g} ${g}`} focusable="false">
        {track(false)}
        {track(true)}
        {state === "offline" ? bar(0) : null}
        {state === "offline" || state === "stale" ? bar(g - r) : null}
        {state === "timetable" ? null : (
          <circle className={still ? undefined : cx(s.train, "ct-arrive-solid")} cx={g / 2 - (state === "stale" ? r / 2 : 0)} cy={g / 2} r={lamp - (state === "offline" ? (g > 8 ? 1 : 0.5) : 0)} />
        )}
      </svg>
    </span>
  );
}
