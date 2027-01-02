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

/** How far along the line its nearest point to `point` is, in whole metres. Of points equally near, the first along the line. */
export function alongM(line: LngLat[], point: LngLat): number {
  let best = Infinity, along = 0, walked = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = offset(point, line[i - 1]!);
    const [bx, by] = offset(point, line[i]!);
    const [dx, dy] = [bx - ax, by - ay];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const away = Math.hypot(ax + t * dx, ay + t * dy);
    const segment = Math.hypot(...offset(line[i - 1]!, line[i]!));
    if (away < best) { best = away; along = walked + t * segment; }
    walked += segment;
  }
  return Math.round(along);
}
