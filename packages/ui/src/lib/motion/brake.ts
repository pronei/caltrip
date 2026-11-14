// Braking distance: the farther a move, the longer it takes, but sub-linearly, so long moves
// still feel brisk. A move of zero takes the minimum.
import motion from "../../tokens/motion.json";
import { DUR } from "./values";

const clamp = (min: number, v: number, max: number) => Math.min(max, Math.max(min, v));

/** Duration in ms (integer) for a move of `px` pixels. Non-finite input counts as 0. */
export function brake(px: number): number {
  const d = Number.isFinite(px) ? Math.abs(px) : 0;
  const { min, base, k, max } = motion.brake;
  return Math.round(clamp(min, base + k * Math.sqrt(d), max));
}

/** Duration in ms (integer) for a camera move of `levels` zoom levels; five levels take the full 640 ms. */
export function brakeZoom(levels: number): number {
  const d = Number.isFinite(levels) ? Math.abs(levels) : 0;
  return Math.round(clamp(DUR.doors, motion.brake.max * Math.sqrt(d / 5), motion.brake.max));
}
