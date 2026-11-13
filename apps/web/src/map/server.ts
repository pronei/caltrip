// What the map pages hand the island, built at build time from @caltrip/data. Server-only: it imports the whole
// schedule (@caltrip/data/caltrain), so only Astro frontmatter and the timetable.json endpoint may import it.
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import * as fx from "@caltrip/data/fixtures";
import type { Connection } from "@caltrip/data";
import corridor from "./data/corridor.json";
import type { LngLat, MapFirstPaint, MapStation } from "./model";
import { boardAt, timetableSlice, vehiclesAt, type TimetablePayload } from "./timetable";

/** The Saturday after the scenario's Thursday: which stations have weekend service. */
const WEEKEND_DATE = "2026-10-24";

function servedOn(date: string): Set<string> {
  return new Set(caltrain.trainsOn(date).flatMap((t) => t.stops.map((s) => s.stationId)));
}

/**
 * The 30 stations with scheduled service, San Francisco to Gilroy: names, zones and Express stops from
 * @caltrip/data, the days they are served from its calendars, and where each sits on the drawn line from tools/map.
 * (Stanford, served only on event days, has no place on the line and is left out.)
 */
export function mapStations(): MapStation[] {
  const weekday = servedOn(fx.SERVICE_DATE), weekend = servedOn(WEEKEND_DATE);
  return corridor.stations.map((g) => {
    const s = caltrain.station(g.id);
    if (!s) throw new Error(`corridor.json has ${g.id}, which @caltrip/data does not`);
    const days = weekday.has(s.id) && weekend.has(s.id) ? "daily" : weekend.has(s.id) ? "weekends" : "weekdays";
    return { id: s.id, name: s.name, zone: s.zone, express: s.express, at: g.at as LngLat, measure: g.measure, days };
  });
}

/** The scenario's notices per station: alerts that name it, except planned ones (fare changes, the holiday train). */
export function mapNotices(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const a of fx.alerts) {
    if (a.severity === "planned") continue;
    for (const id of a.affects.stationIds) (out[id] ??= []).push(a.title);
  }
  return out;
}

/** Trains and the board at the scenario's 5:57 PM, so the page is complete before the island fetches the timetable. */
export function firstPaint(stationId?: string): MapFirstPaint {
  return {
    now: fx.NOW,
    vehicles: vehiclesAt(caltrain, fx.realtime, fx.NOW),
    board: stationId ? boardAt(caltrain, fx.realtime, stationId, fx.NOW) : undefined,
  };
}

/** Connecting services with next departures, where the fixture scenario has them (San Jose Diridon; illustrative). */
export const fixtureConnections: Record<string, Connection[]> = fx.connections;

/** Seconds since the fixture's real-time layer last updated, at the scenario's moment (illustrative). */
export const LIVE_AGE_SECONDS = fx.LIVE_AGE_SECONDS;

/** The rider's saved trip starts here: the Area and Station tiers open on it when no station is named. */
export const HOME_STATION = fx.SAVED_TRIP.from;

/** /map/timetable.json: the trains still running at the scenario's moment and the real-time layer. */
export function timetablePayload(): TimetablePayload {
  const from = fx.NOW.slice(11, 16); // "17:57", local time in the scenario's offset
  return { now: fx.NOW, data: timetableSlice(caltrainData, fx.SERVICE_DATE, from), realtime: fx.realtime };
}
