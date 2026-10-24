// Geometry for the live map: positions along the Caltrain line, Web Mercator, and map scale.
import type { LngLat } from "./data/types";

const R = 6371008.8;
const RAD = Math.PI / 180;

/** Metres between two points, equirectangular per segment: the same measure tools/map uses for station positions. */
export function distance(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const y = (b[1] - a[1]) * RAD;
  return Math.hypot(x, y) * R;
}

/** Degrees clockwise from north, from a to b. */
export function bearing(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const y = b[1] - a[1];
  return (Math.atan2(x, y) / RAD + 360) % 360;
}

export interface MeasuredLine {
  coords: LngLat[];
  /** Metres from the first point to each point. */
  cum: number[];
  length: number;
}

export function measureLine(coords: LngLat[]): MeasuredLine {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i]));
  return { coords, cum, length: cum[cum.length - 1] };
}

/** The point `m` metres along the line and the line's heading there (towards increasing measure). */
export function pointAt(line: MeasuredLine, m: number): { at: LngLat; heading: number } {
  const { coords, cum } = line;
  const x = Math.max(0, Math.min(line.length, m));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= x) lo = mid;
    else hi = mid;
  }
  const a = coords[lo], b = coords[hi];
  const span = cum[hi] - cum[lo];
  const t = span ? (x - cum[lo]) / span : 0;
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: bearing(a, b) };
}

/**
 * The line's general direction at `m`, from `span` metres before to `span` after. Shapes kink at platforms and
 * crossovers, so a single segment's heading is too noisy to choose which side of the line a label goes on.
 */
export function headingAround(line: MeasuredLine, m: number, span = 300): number {
  return bearing(pointAt(line, m - span).at, pointAt(line, m + span).at);
}

/** Web Mercator, 0–1 across the world. */
export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => (1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2;
export const lonOf = (x: number) => x * 360 - 180;
export const latOf = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;

/** Ground metres per CSS pixel at a latitude and zoom, for MapLibre's 512-pixel world. */
export function metersPerPixel(lat: number, zoom: number): number {
  return (2 * Math.PI * 6378137 * Math.cos(lat * RAD)) / (512 * 2 ** zoom);
}
