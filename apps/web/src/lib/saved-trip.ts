/**
 * What Now's two islands, the hero (`SavedTripIsland`) and the desk board beside it (`NowDeskIsland`), must agree on:
 * the trip saved on this page and the moment `?at` sets. In both islands' first script, so it imports nothing.
 */
import type { Pair } from "./no-direct";

export const SAVED_TRIP_KEY = "caltrip.savedTrip";

/** The last trip saved since the page opened, for a board that hydrates after it (it waits for 960px). */
let latest: Pair | null = null;
const listeners = new Set<(p: Pair) => void>();

/** Storage can be blocked (cookies off, some private modes), and then every call throws: the choice holds for this visit only. */
export const keepTrip = (value: string): void => { try { localStorage.setItem(SAVED_TRIP_KEY, value); } catch { /* not kept */ } };

/** The rider saved `p` in the hero's form: kept on the device, and told to whoever follows it on this page. */
export function saveTrip(p: Pair): void {
  keepTrip(JSON.stringify(p));
  latest = p;
  for (const l of [...listeners]) l(p);
}

/** Calls `l` with each trip saved on this page, at once with the last one if there is one. Returns the way to stop. */
export function onTripSaved(l: (p: Pair) => void): () => void {
  listeners.add(l);
  if (latest) l(latest);
  return () => void listeners.delete(l);
}

/** The moment `?at=<ISO>` sets, or null (none asked for, or not a date): Now is then the clock's. */
export function momentAsked(q: URLSearchParams): Date | null {
  const at = q.get("at"), d = at ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}
