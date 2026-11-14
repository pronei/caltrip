// The map's view of the kit's motion runtime (packages/ui/src/lib/motion).
import { brake, brakeZoom, reducedMotion } from "@caltrip/ui";

/** How long a tier snap takes: the braking distance for the zoom levels it covers (Arrive curve; see brakeZoom). */
export function snapMs(fromZoom: number, toZoom: number): number {
  return brakeZoom(toZoom - fromZoom);
}

/** How long a pure pan of `px` screen pixels takes (the leash recentre). */
export function panMs(px: number): number {
  return brake(px);
}

/** How long a train marker glides to its new position after a feed update. */
export const GLIDE_MS = 2000;

export const prefersReducedMotion = reducedMotion;
