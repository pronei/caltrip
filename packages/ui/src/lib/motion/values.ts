// The motion tokens as typed values. motion.json is the single source; tokens.css is generated
// from it. Curves as functions of progress (rAF and MapLibre easing) live in curve.ts.
import motion from "../../tokens/motion.json";

export type Curve = "arrive" | "depart" | "glide" | "roll";
type Bezier = readonly [number, number, number, number];

export const EASE = motion.ease as unknown as Record<Curve, Bezier>;
/**
 * Durations in ms. `rest` is not a motion's length but the wait before something shown on hover appears: a pointer
 * resting that long means it (a system card's peek, a control's name beside it), and a sweep past opens nothing.
 */
export const DUR = motion.dur as { roll: number; doors: number; stop: number; run: number; signal: number; rest: number };
/** The only distances (px) a figure or card may travel. */
export const TRAVEL = motion.travel as readonly number[];

/** The CSS timing function for a curve, e.g. "cubic-bezier(0, 0, 0.2, 1)". */
export function easing(curve: Curve): string {
  return `cubic-bezier(${EASE[curve].join(", ")})`;
}

/** Read at call time. False where there is no matchMedia (server, tests). */
export function reducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
