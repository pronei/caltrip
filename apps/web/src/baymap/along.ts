// A point and a stretch of a line by distance along it: where a train `alongM` metres along its line is drawn, and
// its tail. Measured the way the service and tools/map measure the same shape (geo.ts › distance), so "4,000 m
// along" is the same place on the page as in the live service.
import { bearing, distance } from "../map/geo";
import type { LngLat } from "../map/model";

export interface Measured {
  shape: LngLat[];
  /** Metres along, per point. */
  at: number[];
  lengthM: number;
}

export function measure(shape: LngLat[]): Measured {
  const at = [0];
  for (let i = 1; i < shape.length; i++) at.push(at[i - 1] + distance(shape[i - 1], shape[i]));
  return { shape, at, lengthM: at[at.length - 1] ?? 0 };
}

/** The segment holding `x` (already clamped): the index of its first point. */
function segment(m: Measured, x: number): number {
  let lo = 0, hi = m.at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m.at[mid] <= x) lo = mid;
    else hi = mid;
  }
  return lo;
}

function interpolate(m: Measured, i: number, x: number): LngLat {
  const a = m.shape[i], b = m.shape[i + 1] ?? a;
  const span = (m.at[i + 1] ?? m.at[i]) - m.at[i];
  const t = span > 0 ? (x - m.at[i]) / span : 0;
  if (t <= 0) return a;
  if (t >= 1) return b;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The point `alongM` metres along, clamped to the line, and the line's bearing there (toward increasing measure). */
export function pointAt(m: Measured, alongM: number): { at: LngLat; bearing: number } {
  if (m.shape.length < 2) return { at: m.shape[0] ?? [0, 0], bearing: 0 };
  const x = Math.max(0, Math.min(m.lengthM, alongM));
  const i = segment(m, x);
  return { at: interpolate(m, i, x), bearing: bearing(m.shape[i], m.shape[i + 1]) };
}

/** The line from `fromM` to `toM`: at least 2 points; in travel order (reversed) when fromM > toM. */
export function slice(m: Measured, fromM: number, toM: number): LngLat[] {
  const lo = Math.max(0, Math.min(m.lengthM, Math.min(fromM, toM)));
  const hi = Math.max(0, Math.min(m.lengthM, Math.max(fromM, toM)));
  const out: LngLat[] = [pointAt(m, lo).at];
  for (let i = segment(m, lo) + 1; i < m.at.length && m.at[i] < hi; i++) out.push(m.shape[i]);
  out.push(pointAt(m, hi).at);
  return fromM > toM ? out.reverse() : out;
}
