// Train markers between feed updates. Every update, each train glides from where it is drawn to its newly reported
// position, along the line (so it never cuts a curve) and with the Glide easing. The map drives this from
// requestAnimationFrame, never from a CSS transition on the layer. With reduced motion, markers jump.
import { measureOf } from "./data/replay";
import type { LngLat, VehiclePosition } from "./data/types";
import { headingAround, pointAt, type MeasuredLine } from "./geo";

export interface DrawnTrain {
  position: VehiclePosition;
  measure: number;
  at: LngLat;
  /** Degrees clockwise from north, the way the train runs. */
  bearing: number;
  /** The line's general direction at the train, towards increasing measure (San Francisco → Gilroy). */
  lineHeading: number;
}

interface Track {
  position: VehiclePosition;
  from: number;
  to: number;
  start: number;
}

/** A jump this long is a new run or a reset, not movement: draw it at once. */
const TELEPORT_METRES = 5000;

export class VehicleAnimator {
  private tracks = new Map<string, Track>();

  constructor(
    private line: MeasuredLine,
    private ease: (t: number) => number,
    private durationMs: number,
  ) {}

  /** Takes a feed update at time `now` (performance.now()). Trains missing from it leave the map. */
  update(positions: VehiclePosition[], now: number, instant = false): void {
    const next = new Map<string, Track>();
    for (const p of positions) {
      const to = measureOf(p);
      const prev = this.tracks.get(p.train);
      const from = prev && !instant && Math.abs(this.measureAt(prev, now) - to) < TELEPORT_METRES ? this.measureAt(prev, now) : to;
      next.set(p.train, { position: p, from, to, start: now });
    }
    this.tracks = next;
  }

  setDuration(ms: number): void {
    this.durationMs = ms;
  }

  private progress(t: Track, now: number): number {
    return this.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (now - t.start) / this.durationMs));
  }

  private measureAt(t: Track, now: number): number {
    return t.from + (t.to - t.from) * this.ease(this.progress(t, now));
  }

  /** Where every train is drawn at `now`, and whether any is still moving. */
  frame(now: number): { trains: DrawnTrain[]; moving: boolean } {
    const trains: DrawnTrain[] = [];
    let moving = false;
    for (const t of this.tracks.values()) {
      if (t.from !== t.to && this.progress(t, now) < 1) moving = true;
      const measure = this.measureAt(t, now);
      const { at, heading } = pointAt(this.line, measure);
      trains.push({
        position: t.position,
        measure,
        at,
        lineHeading: headingAround(this.line, measure),
        bearing: t.position.direction === "sb" ? heading : (heading + 180) % 360,
      });
    }
    return { trains, moving };
  }
}
