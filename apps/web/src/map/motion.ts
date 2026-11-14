// The map's view of the kit's motion runtime (packages/ui/src/lib/motion).
import { curveFn, DUR, reducedMotion } from "@caltrip/ui";

export interface Motion {
  /** Doors: sheets, disclosures and the map's tier snaps. Settles, never overshoots. */
  doors: (t: number) => number;
  /** Glide: train markers moving to a new position. */
  glide: (t: number) => number;
  doorsMs: number;
}

export function readMotion(): Motion {
  return { doors: curveFn("arrive"), glide: curveFn("glide"), doorsMs: DUR.doors };
}

/** A tier snap covers five zoom levels; the Doors curve over 220 ms would be a jolt, so snaps take longer on the same curve. */
export const SNAP_MS = 640;
/** How long a train marker glides to its new position after a feed update. */
export const GLIDE_MS = 2000;

export const prefersReducedMotion = reducedMotion;
