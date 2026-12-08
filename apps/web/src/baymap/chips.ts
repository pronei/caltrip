// How a Caltrain train is drawn on the map: a numbered chip, or (on a phone, zoomed out) just its dot; and what its
// dot says about how sure the map is of its place, in the same five shapes as the kit's TrainMark and the sheet's key.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { TrainMarkState } from "@caltrip/ui";
import type { MapVehicle } from "../map/model";
import type { Band } from "./camera";

export type ChipMode = "chip" | "dot";

/** Caltrain trains are chips, except on a phone in the far band, where only the picked train keeps its chip. */
export function chipMode(b: Band, wide: boolean, picked: boolean): ChipMode {
  return wide || b !== "far" || picked ? "chip" : "dot";
}

/**
 * A report older than this is "getting old". It is the report's age, not the fetch interval, so it holds for any
 * number of keys (#219): with three or more the service fetches positions about every minute and a mark is rarely
 * past it; with one, about every 169 s (services/live README › The budget), so a mark spends the latter part of each
 * interval "getting old", which it is: the train has gone on 90 s or more since. The key says it in time ("in the last
 * 90 seconds"), never as an interval.
 */
export const AGEING_SECONDS = 90;

/**
 * The dot's state: the timetable, stop times, an old report, a fresh one. Never "picked": a picked train is drawn as
 * its badge (Badge.tsx), and the dot under it keeps saying what the map knows, for when the badge Departs.
 */
export function markState(v: MapVehicle, now: number): Exclude<TrainMarkState, "picked"> {
  if (v.provenance === "schedule") return "timetable";
  if (v.estimated) return "estimated";
  const at = Date.parse(v.asOf);
  return v.provenance === "live" && Number.isFinite(at) && now - at > AGEING_SECONDS * 1000 ? "ageing" : "reported";
}

/** Another system's train in the same shapes: the timetable, stop times, an old report, a fresh one. */
export function netMarkState(v: NetworkVehicle, now: number): Exclude<TrainMarkState, "picked"> {
  if (v.source === "timetable") return "timetable";
  if (v.source === "estimated") return "estimated";
  const at = Date.parse(v.asOf);
  return Number.isFinite(at) && now - at > AGEING_SECONDS * 1000 ? "ageing" : "reported";
}

// ── Where a chip sits beside its dot ─────────────────────────────────────────────────────────────────────────────────
// Station names are the map's symbols and are placed without knowing where the chips are, so the chips step aside
// for them (#187): each chip tries its own side first (northbound left of its dot, southbound right, so two trains
// passing don't share a spot), then the other side, above, below, and the four corners, and takes the spot that
// covers least of the station names and of the other chips (chooseSides). It goes back to its own side as soon as
// that is free, and otherwise keeps a free spot it already has, so a chip doesn't flit between two equal spots. A
// chip moving to another spot is there at once: it is a figure.

export type ChipSide = "right" | "left" | "above" | "below" | "above-right" | "above-left" | "below-right" | "below-left";

/** A box on the map's screen, in pixels from its top left. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The chip's height (the kit's TrainChip at `sm`). */
export const CHIP_H = 20;
/** From the dot's centre to the near edge of its chip; the picked train's chip is 7px off its badge's 28px disc. */
const GAP = 12;
const GAP_PICKED = 21;
/** A corner spot's corner is this far across and this far up or down from the dot's centre (clear of the dot's edge). */
const CORNER = 7;
const CORNER_PICKED = 15;

/** A chip's own side: northbound left of its dot, southbound right. */
export const homeSide = (direction: string | undefined): "left" | "right" => (direction === "nb" ? "left" : "right");

/** Where a chip `w` wide covers, on `side` of a dot centred at `x`, `y` (BayMap.module.css › .trainLabel draws the same). */
export function chipBox(x: number, y: number, side: ChipSide, w: number, picked = false): Box {
  const g = picked ? GAP_PICKED : GAP;
  const k = picked ? CORNER_PICKED : CORNER;
  switch (side) {
    case "right":
      return { left: x + g, top: y - CHIP_H / 2, right: x + g + w, bottom: y + CHIP_H / 2 };
    case "left":
      return { left: x - g - w, top: y - CHIP_H / 2, right: x - g, bottom: y + CHIP_H / 2 };
    case "above":
      return { left: x - w / 2, top: y - g - CHIP_H, right: x + w / 2, bottom: y - g };
    case "below":
      return { left: x - w / 2, top: y + g, right: x + w / 2, bottom: y + g + CHIP_H };
    case "above-right":
      return { left: x + k, top: y - k - CHIP_H, right: x + k + w, bottom: y - k };
    case "above-left":
      return { left: x - k - w, top: y - k - CHIP_H, right: x - k, bottom: y - k };
    case "below-right":
      return { left: x + k, top: y + k, right: x + k + w, bottom: y + k + CHIP_H };
    case "below-left":
      return { left: x - k - w, top: y + k, right: x - k, bottom: y + k + CHIP_H };
  }
}

export const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export interface ChipAsk {
  /** The dot's centre on the screen. */
  x: number;
  y: number;
  /** The chip's width in pixels. */
  w: number;
  home: "left" | "right";
  /** The spot it had last time, if any. */
  was?: ChipSide;
  picked?: boolean;
}

const OTHER = { right: "left", left: "right" } as const;

/**
 * How deep a spot sits on the names: their count under the chip's box, then under the box 6px in (an 8px band down
 * its middle), so a name only touched at its edge costs less than one under the chip's middle.
 */
const INSETS = [0, 6];
/** A chip on another chip hides its number: worse than sitting right over a name. */
const CHIP_COST = 4;

const inset = (b: Box, d: number): Box => ({ left: b.left + d, top: b.top + d, right: b.right - d, bottom: b.bottom - d });

/**
 * A spot for each chip, given how many station names a box meets (`namesUnder`, the map's placed labels). Each chip
 * in turn takes its cheapest spot clear of the chips placed before it; then each chip whose spot isn't free tries
 * every pair of spots with each chip in its way, so one placed early can make way for one placed after it.
 */
export function chooseSides(chips: ChipAsk[], namesUnder: (b: Box) => number): ChipSide[] {
  const names = new Map<string, number>();
  const boxOf = (i: number, side: ChipSide) => chipBox(chips[i].x, chips[i].y, side, chips[i].w, chips[i].picked);
  const onNames = (i: number, side: ChipSide) => {
    const key = `${i}${side}`;
    let n = names.get(key);
    if (n === undefined) {
      const box = boxOf(i, side);
      n = 0;
      for (const d of INSETS) {
        const k = namesUnder(inset(box, d));
        if (!k) break;
        n += k;
      }
      names.set(key, n);
    }
    return n;
  };
  const sides: (ChipSide | null)[] = chips.map(() => null);
  /** What chip `i` costs on `side`, against every placed chip but those in `skip`. */
  const cost = (i: number, side: ChipSide, skip: number[] = []) => {
    const box = boxOf(i, side);
    let n = onNames(i, side);
    sides.forEach((s, j) => {
      if (s && j !== i && !skip.includes(j) && overlaps(boxOf(j, s), box)) n += CHIP_COST;
    });
    return n;
  };
  /** Ties go to the chip's own side, then the other side, above, below, then the corners on its own side first. */
  const order = (c: ChipAsk): ChipSide[] => [c.home, OTHER[c.home], "above", "below", `above-${c.home}`, `below-${c.home}`, `above-${OTHER[c.home]}`, `below-${OTHER[c.home]}`];
  const pick = (i: number, was: ChipSide | undefined): ChipSide => {
    const c = chips[i];
    if (cost(i, c.home) === 0) return c.home;
    if (was && was !== c.home && cost(i, was) === 0) return was;
    let best: ChipSide = c.home, bestN = cost(i, c.home);
    for (const side of order(c).slice(1)) {
      const n = cost(i, side);
      if (n < bestN) (best = side), (bestN = n);
      if (!bestN) break;
    }
    return best;
  };
  chips.forEach((c, i) => (sides[i] = pick(i, c.was)));
  // Repair: a chip not free tries each of its spots with each spot of a chip in one of them, so that one can make way.
  chips.forEach((ci, i) => {
    if (cost(i, sides[i]!) === 0) return;
    const mine = order(ci).map((s) => boxOf(i, s));
    chips.forEach((_, j) => {
      if (j === i || cost(i, sides[i]!) === 0) return;
      const theirs = boxOf(j, sides[j]!);
      if (!mine.some((m) => overlaps(m, theirs))) return;
      const pair = (a: ChipSide, b: ChipSide) => cost(i, a, [j]) + cost(j, b, [i]) + (overlaps(boxOf(i, a), boxOf(j, b)) ? CHIP_COST : 0);
      let best: [ChipSide, ChipSide] | null = null, bestN = pair(sides[i]!, sides[j]!);
      for (const a of order(ci)) for (const b of order(chips[j])) {
        const n = pair(a, b);
        if (n < bestN) (best = [a, b]), (bestN = n);
      }
      if (best) [sides[i], sides[j]] = best;
    });
  });
  return sides as ChipSide[];
}
