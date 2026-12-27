// What a press on the map means where targets overlap, Caltrain first: pure, in the lazy chunk with the controller.
// Every train has a 44px target round its dot, and Caltrain's chip one round its number; these reach over each other
// and over the stations' marks and names, so a press goes to what is painted under it, then to Caltrain, then to the
// nearest of the rest. (A press on a Caltrain dot or chip itself is its own button's, islands/BayMap.tsx.)
import { CHIP_H, type Box } from "./chips";

type Spot = { x: number; y: number };
/** Another system's dot as painted: 6px and its 2.5px edge (style.ts › MARK). */
export const PAINTED_PX = 9;
/** A target's reach from a dot's centre: 44px across. */
export const REACH_PX = 22;
/** ...and past a chip's edges, so its 20px of height answers over 44. */
export const CHIP_REACH_PX = (44 - CHIP_H) / 2;

export interface CaltrainSpot extends Spot {
  id: string;
  /** Its numbered chip on the screen, where it has one. */
  chip?: Box;
}

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const outside = (p: Spot, b: Box) => Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right), Math.max(b.top - p.y, 0, p.y - b.bottom));

/**
 * The train a press at `p` picks, or null (a station's, or nothing's). `other`: the nearest other system's dot in
 * reach and how far off it is. `station`: how far off the Caltrain station is whose painted mark or name is under `p`,
 * or null when none is.
 */
export function trainAt(p: Spot, caltrain: CaltrainSpot[], other: { id: string; d: number } | null, station: number | null): string | null {
  let id: string | null = null, nearest = Infinity, dot = Infinity;
  for (const t of caltrain) {
    const d = far(p, t), chip = t.chip ? outside(p, t.chip) : Infinity;
    if (d > REACH_PX && chip > CHIP_REACH_PX) continue;
    const k = Math.min(d, chip);
    if (k < nearest) (id = t.id), (nearest = k), (dot = d);
  }
  if (other && other.d <= PAINTED_PX && other.d < dot) return other.id;
  // On a station's own mark or name: the station, unless the train is standing at it.
  if (station !== null && station < dot) return null;
  return id ?? other?.id ?? null;
}
