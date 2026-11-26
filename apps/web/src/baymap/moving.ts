// Where a train is between reports, by the page's clock (the service's, never the device's): from where it was
// reported toward its next stop, so that it arrives at the expected time, and never past that stop on its own. What
// its mark says about that place: a halo that widens as the report ages, a tail as long as the last 30 seconds of
// travel, one ring when a new report comes, and the Glide that corrects it. Pure; the layers draw what this says.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { curveFn } from "@caltrip/ui";

/** A report this old (seconds) has the widest halo. */
export const HALO_CAP_S = 180;
/** The tail is the stretch covered in this many seconds. */
export const TAIL_S = 30;
/** A new report corrects the mark with a Glide this long, at most. */
export const CORRECT_MS = 600;
/** Metres per second: slower than this is standing, and has no tail. */
export const MIN_SPEED = 0.5;
/** A correction longer than this is a jump: the tab was hidden, or the train was misplaced; nothing sweeps the map. */
export const JUMP_M = 2000;
/** A report older than this (ms) fires no ring: it is news to nobody, and a tab coming back must not fire them all. */
export const RING_FRESH_MS = 20_000;

const glide = curveFn("glide");

const time = (iso: string | undefined): number => (iso ? Date.parse(iso) : NaN);

/** The run from the report to the next stop, or null when the train stays where it was reported. */
function run(v: NetworkVehicle): { t0: number; t1: number; from: number; to: number } | null {
  if (v.standing || !v.next) return null;
  const t0 = time(v.asOf), t1 = time(v.next.at);
  // A next stop due before the report (a late train) or a time that can't be read: it stays put.
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return null;
  return { t0, t1, from: v.alongM, to: v.next.alongM };
}

/** Metres along its line at `now` (ms, page clock): from alongM at asOf toward next.alongM, arriving at next.at. */
export function alongAt(v: NetworkVehicle, now: number): number {
  const r = run(v);
  if (!r || now <= r.t0) return v.alongM;
  if (now >= r.t1) return r.to;
  return r.from + ((r.to - r.from) * (now - r.t0)) / (r.t1 - r.t0);
}

/** Metres per second at `now`; 0 when standing, with no next stop, or once the next stop's time has passed. */
export function speedAt(v: NetworkVehicle, now: number): number {
  const r = run(v);
  if (!r || now >= r.t1) return 0;
  return Math.abs(r.to - r.from) / ((r.t1 - r.t0) / 1000);
}

/** The stretch covered in the last TAIL_S seconds as [fromM, toM], or null: standing, slower than MIN_SPEED, or no `prev` (a trip not yet seen to pass a stop). */
export function tailAt(v: NetworkVehicle, now: number): [number, number] | null {
  if (!v.prev || v.standing) return null;
  const speed = speedAt(v, now);
  if (speed < MIN_SPEED) return null;
  const to = alongAt(v, now);
  const dir = (v.next?.alongM ?? to) >= v.alongM ? 1 : -1;
  // Never further back than where the train was reported: before that the page doesn't know where it was.
  const behind = dir > 0 ? Math.max(to - speed * TAIL_S, v.alongM) : Math.min(to + speed * TAIL_S, v.alongM);
  return Math.abs(to - behind) < 1 ? null : [behind, to];
}

/** 0 to 1: the report's age over HALO_CAP_S. Estimated and timetable marks return 1 (their halo doesn't vary). */
export function haloAt(v: NetworkVehicle, now: number): number {
  if (v.source !== "reported") return 1;
  const t = time(v.asOf);
  if (!Number.isFinite(t)) return 1;
  return Math.min(1, Math.max(0, (now - t) / 1000 / HALO_CAP_S));
}

/** A correction in progress: where to draw between the place it was drawn and its new place, `elapsed` ms after the report came. */
export function corrected(drawnM: number, targetM: number, elapsed: number, reduced: boolean): number {
  if (reduced || elapsed >= CORRECT_MS || Math.abs(targetM - drawnM) > JUMP_M) return targetM;
  if (elapsed <= 0) return drawnM;
  return drawnM + (targetM - drawnM) * glide(elapsed / CORRECT_MS);
}

/** True when this report should fire the ring: it is newer than the last one seen for this id, it is `reported`, and it is under 20 s old. */
export function isFresh(v: NetworkVehicle, lastAsOf: string | undefined, now: number): boolean {
  if (v.source !== "reported" || v.asOf === lastAsOf) return false;
  const t = time(v.asOf);
  if (!Number.isFinite(t)) return false;
  if (lastAsOf !== undefined && !(t > time(lastAsOf))) return false;
  return now - t < RING_FRESH_MS;
}
