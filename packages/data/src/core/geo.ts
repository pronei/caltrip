/** Distances along a line, in metres. Good to well under a metre over the length of a rail system's segments. */
import type { LngLat } from "./types.ts";

const RADIUS = 6_371_008.8;
const RAD = Math.PI / 180;

/** `b` as metres east and north of `a`, on a flat projection that holds between near points. */
function offset(a: LngLat, b: LngLat): [x: number, y: number] {
  return [(b[0] - a[0]) * RAD * RADIUS * Math.cos(((a[1] + b[1]) / 2) * RAD), (b[1] - a[1]) * RAD * RADIUS];
}

/** The line's length in whole metres. */
export function lengthM(line: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(...offset(line[i - 1]!, line[i]!));
  return Math.round(total);
}

/** The line's nearest point to `point`: where it is, and in metres how far along the line and how far from `point`. Of points equally near, the first along the line. */
export function closest(line: LngLat[], point: LngLat): { point: LngLat; along: number; away: number } {
  let away = Infinity, along = 0, walked = 0;
  let found = line[0] ?? point;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [ax, ay] = offset(point, a);
    const [bx, by] = offset(point, b);
    const [dx, dy] = [bx - ax, by - ay];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    const segment = Math.hypot(...offset(a, b));
    if (d < away) { away = d; along = walked + t * segment; found = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }
    walked += segment;
  }
  return { point: found, along, away };
}

/** How far along the line its nearest point to `point` is, in whole metres. */
export function alongM(line: LngLat[], point: LngLat): number {
  return Math.round(closest(line, point).along);
}

/**
 * The pieces of `track` more than `metres` from `other`, each from where it leaves `other` to where it comes back. Such
 * an end is put on `onto`, which is `other` as it is drawn, so a piece meets the line it left. Measured at the track's points.
 */
export function apartFrom(track: LngLat[], other: LngLat[], metres: number, onto: LngLat[] = other): LngLat[][] {
  const apart = track.map((p) => closest(other, p).away > metres);
  const pieces: LngLat[][] = [];
  for (let i = 0; i < track.length; i++) {
    if (!apart[i]) continue;
    const piece: LngLat[] = i > 0 ? [closest(onto, track[i - 1]!).point] : [];
    while (apart[i]) piece.push(track[i++]!);
    if (i < track.length) piece.push(closest(onto, track[i]!).point);
    pieces.push(piece);
  }
  return pieces;
}
