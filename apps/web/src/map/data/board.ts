// Departures from a station at a moment of the scenario day: the published timetable, with the fixture's
// illustrative tracks, delays and boarding status laid over it.
import { schedule, stations } from "./index";
import { callsOf } from "./replay";
import { DELAYS, TRACKS } from "./scenario";
import type { Departure } from "./types";

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Trains leaving `stationId` from a minute before `t` (service-day seconds) to `windowMinutes` after, soonest first.
 * A train standing at the platform is `boarding`; one that left in the last minute is `departed`.
 */
export function departuresAt(stationId: string, t: number, windowMinutes = 75): Departure[] {
  const index = stations.findIndex((s) => s.id === stationId);
  const rows: (Departure & { at: number })[] = [];
  for (const trip of schedule.trips) {
    const i = trip.stops.findIndex((s) => s[0] === index);
    if (i < 0 || i === trip.stops.length - 1) continue; // not calling here, or ending here
    const timetabled = trip.stops[i][trip.stops[i].length - 1];
    const call = callsOf(trip.train)?.[i];
    if (!call || call.departs < t - 60 || call.departs > t + windowMinutes * 60) continue;
    const status = call.departs < t ? "departed" : t >= call.arrives ? "boarding" : "scheduled";
    const track = TRACKS[stationId]?.[trip.train];
    const delayMinutes = DELAYS[trip.train];
    rows.push({
      train: trip.train,
      service: trip.service,
      direction: trip.direction,
      departs: hhmm(timetabled),
      delayMinutes,
      track: track?.track,
      trackChangedFrom: track?.changedFrom,
      status,
      destination: stations[trip.stops[trip.stops.length - 1][0]].name,
      provenance: "schedule",
      illustrative: Boolean(track || delayMinutes || status === "boarding"),
      at: call.departs,
    });
  }
  return rows.sort((a, b) => a.at - b.at).map(({ at: _, ...d }) => d);
}

/** Minutes from `t` (service-day seconds) until a departure, with its delay. */
export function minutesUntil(d: Departure, t: number): number {
  const [h, m] = d.departs.split(":").map(Number);
  return Math.round((h * 3600 + m * 60 + (d.delayMinutes ?? 0) * 60 - t) / 60);
}
