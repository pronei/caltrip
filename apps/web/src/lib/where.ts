/**
 * Where a train is now, from its own trip view (`useLive` on the train's number, while its Plan row is open). Only what
 * 511 says: the stops 511 reported the train left (not those the timetable alone marked departed) or 511's position, a
 * stop's time only when 511 gave one (it publishes none for stops already left), and nothing at all for another run, a
 * train not under way, a cancelled one, or one that has gone past the rider's destination.
 * Loaded with the open row, not in the page's first script.
 */
import type { TripView } from "@caltrip/data/live/browser";
import { clockMinutes } from "./clock";
import type { Pair, PlanOption } from "./trips";

const clock = (iso: string, timeZone: string) => {
  const m = clockMinutes(iso, timeZone), h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** "2 stops away" (before the rider's stop), "Left Millbrae" or "Left Millbrae at 5:48 PM" (after it), or null. */
export function whereNow(view: TripView | null, o: Pick<PlanOption, "departsAt">, pair: Pair, name: (id: string) => string, timeZone: string): string | null {
  if (!view || view.status !== "running") return null;
  const stops = view.stops;
  const i = stops.findIndex((s) => s.stationId === pair.from);
  const j = stops.findIndex((s, k) => k > i && s.stationId === pair.to);
  // The run this row is: the train's stop at the rider's origin is at the option's scheduled instant.
  if (i < 0 || j < 0 || Date.parse(stops[i]!.scheduledAt) !== o.departsAt) return null;
  if (stops[j]!.status === "departed" || stops[i]!.status === "skipped" || stops[i]!.status === "cancelled") return null;
  // The last stop 511 says the train has left. With no trip update from 511 the live service still marks stops departed
  // once their scheduled time passes (`provenance: "schedule"`), and a run "running": that is the timetable, not 511 (#141).
  let left = stops.findLastIndex((s) => s.status === "departed" && s.provenance !== "schedule");
  // 511's own position: between two stops it has left the first; at a station it has reached it, so only the one before.
  const p = view.position;
  if (p && p.provenance !== "schedule") {
    const k = stops.findIndex((s) => s.stationId === p.between[0]);
    if (k >= 0) left = Math.max(left, p.between[0] === p.between[1] ? k - 1 : k);
  }
  if (left < 0 || left >= j) return null;
  if (left < i) {
    // Not at the rider's stop yet: the stops it has still to make, the rider's included.
    const n = stops.slice(left + 1, i + 1).filter((s) => s.status !== "skipped").length;
    return n > 0 ? `${n} ${n === 1 ? "stop" : "stops"} away` : null;
  }
  const at = stops[left]!.provenance !== "schedule" ? stops[left]!.expectedAt : undefined;
  return `Left ${name(stops[left]!.stationId)}${at ? ` at ${clock(at, timeZone)}` : ""}`;
}
