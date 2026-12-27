// Whether a train is at an end of its run, from the timetable: for lib/train-place.ts's words. Apart from it because it
// needs the calendar code, which the screens that use it load after hydration.
import { formatTime, localParts, serviceTimeToEpoch, shiftDate, type Schedule } from "@caltrip/data";
import type { MapVehicle } from "../map/model";
import { AT_PLATFORM_M, hasLeft, type RunEnd } from "./train-place";

/** Metres between two points a few kilometres apart at most. */
function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  return Math.hypot((b.lon - a.lon) * rad * Math.cos(a.lat * rad), (b.lat - a.lat) * rad) * 6_371_000;
}

/** The end of its run `v` is at, at `now`, `late` minutes behind its timetable; null for a train between its ends, or not in the timetable. */
export function runEnd(schedule: Schedule, v: MapVehicle, now: Date | number, late = 0): RunEnd | null {
  const at = Number(now);
  const today = localParts(at).date;
  // The run under way: today's, or yesterday's past midnight, whichever left nearest to now.
  const [run] = [today, shiftDate(today, -1)]
    .flatMap((date) => {
      const stops = schedule.trainsOn(date).find((t) => t.number === v.train)?.stops;
      return stops?.length ? [{ stops, leavesAt: serviceTimeToEpoch(date, stops[0]!.departs) }] : [];
    })
    .sort((a, b) => Math.abs(a.leavesAt - at) - Math.abs(b.leavesAt - at));
  if (!run) return null;
  const origin = run.stops[0]!, terminus = run.stops.at(-1)!.stationId;
  const [a, b] = v.between;
  // Its next stop is still its first one, or it is placed on the first stretch before its time.
  if (b === origin.stationId || (a === origin.stationId && !hasLeft({ timePassed: at >= run.leavesAt + late * 60_000 })))
    return { end: "origin", station: origin.stationId, leaves: formatTime(origin.departs, { meridiem: true }) };
  if (b !== terminus) return null;
  const there = schedule.station(terminus);
  const reported = v.provenance !== "schedule" && !v.estimated;
  return a === b || v.fraction >= 1 || (reported && there && metres(v, there) <= AT_PLATFORM_M) ? { end: "terminus", station: terminus } : null;
}
