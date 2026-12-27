/**
 * Where a Caltrain train is, in words, decided in one place for the map's card, list and glance (`baymap/words.ts`),
 * Now's line at a glance (`lib/line.ts`) and Ride. No imports: Ride and the map load it with their first script.
 */

/** Minutes late as a rider is told: 511's, except that less than a whole minute early is on time (511 rounds 36 s to −1). */
export function toldDelay(stop: { scheduledAt: string; expectedAt?: string; delayMinutes?: number } | undefined): number | undefined {
  const d = stop?.delayMinutes;
  if (d === undefined || d >= 0 || !stop!.expectedAt) return d;
  const early = Math.floor((Date.parse(stop!.scheduledAt) - Date.parse(stop!.expectedAt)) / 60_000);
  return early > 0 ? -early : 0;
}

/**
 * Whether a train has left a stop: 511 says so, its departure time (delay included) has passed, or 511 places it past
 * the next one. A position just beyond the platform is not leaving: 511 reports a waiting train a little off its stop.
 */
export const hasLeft = (is: { saidSo?: boolean; timePassed: boolean; beyondNext?: boolean }): boolean => Boolean(is.saidSo || is.timePassed || is.beyondNext);

/** A train at one end of its run: waiting at its first stop (with the timetable's departure, "8:55 PM", where known), or at its last. */
export type RunEnd = { end: "origin"; station: string; leaves?: string } | { end: "terminus"; station: string };

/** Nearer its last stop than this (m), a train 511 reports is at it: 511's point for a train at a platform is a little off. */
export const AT_PLATFORM_M = 150;

/**
 * "at San Francisco, leaves 8:55 PM by the timetable", "arrived at San Jose Diridon", "at Millbrae", "between Hillsdale
 * and Belmont" or "approaching Palo Alto" (more than 85% of the way there).
 */
export function placeWords(v: { between: readonly [string, string]; fraction: number }, name: (id: string) => string, end?: RunEnd | null): string {
  if (end?.end === "origin") return `at ${name(end.station)}${end.leaves ? `, leaves ${end.leaves} by the timetable` : ""}`;
  if (end) return `arrived at ${name(end.station)}`;
  const [a, b] = v.between;
  // `between: [a, a]` is the service's way of saying the train is at a stop.
  if (a === b || v.fraction <= 0) return `at ${name(a)}`;
  if (v.fraction >= 1) return `at ${name(b)}`;
  return v.fraction > 0.85 ? `approaching ${name(b)}` : `between ${name(a)} and ${name(b)}`;
}
