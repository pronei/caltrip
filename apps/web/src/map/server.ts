// What the map pages hand the island, built at build time from @caltrip/data. Server-only: it imports the whole
// schedule (@caltrip/data/caltrain), so only Astro frontmatter and the timetable.json endpoint may import it.
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import * as fx from "@caltrip/data/fixtures";
import type { Connection } from "@caltrip/data";
import corridor from "./data/corridor.json";
import type { LngLat, MapFirstPaint, MapStation } from "./model";
import { boardAt, NO_REALTIME, timetableSlice, vehiclesAt, type TimetablePayload } from "./timetable";
import { SCENARIO } from "../lib/mode";
import { TYPICAL } from "../lib/schedule";

/** The days that say which stations have weekday and weekend service: the scenario's, or a typical week's. */
const WEEKDAY_DATE = SCENARIO ? fx.SERVICE_DATE : TYPICAL.weekday;
const WEEKEND_DATE = SCENARIO ? "2026-10-24" : TYPICAL.weekend;

function servedOn(date: string): Set<string> {
  return new Set(caltrain.trainsOn(date).flatMap((t) => t.stops.map((s) => s.stationId)));
}

/**
 * The 30 stations with scheduled service, San Francisco to Gilroy: names, zones and Express stops from
 * @caltrip/data, the days they are served from its calendars, and where each sits on the drawn line from tools/map.
 * (Stanford, served only on event days, has no place on the line and is left out.)
 */
export function mapStations(): MapStation[] {
  const weekday = servedOn(WEEKDAY_DATE), weekend = servedOn(WEEKEND_DATE);
  return corridor.stations.map((g) => {
    const s = caltrain.station(g.id);
    if (!s) throw new Error(`corridor.json has ${g.id}, which @caltrip/data does not`);
    const days = weekday.has(s.id) && weekend.has(s.id) ? "daily" : weekend.has(s.id) ? "weekends" : "weekdays";
    return { id: s.id, name: s.name, zone: s.zone, express: s.express, at: g.at as LngLat, measure: g.measure, days };
  });
}

/** The scenario's notices per station: alerts that name it, except planned ones (fare changes, the holiday train). None without it. */
export function mapNotices(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!SCENARIO) return out;
  for (const a of fx.alerts) {
    if (a.severity === "planned") continue;
    for (const id of a.affects.stationIds) (out[id] ??= []).push(a.title);
  }
  return out;
}

/**
 * Scenario: trains and the board at its 5:57 PM, so the page is complete before the island fetches the timetable.
 * Otherwise no moment: no trains and no board until the island has the clock.
 */
export function firstPaint(stationId?: string): MapFirstPaint {
  if (!SCENARIO) return { now: null, vehicles: [] };
  return {
    now: fx.NOW,
    vehicles: vehiclesAt(caltrain, fx.realtime, fx.NOW),
    board: stationId ? boardAt(caltrain, fx.realtime, stationId, fx.NOW) : undefined,
  };
}

/** Connecting services with next departures, where the fixture scenario has them (San Jose Diridon; illustrative). */
export const fixtureConnections: Record<string, Connection[]> = SCENARIO ? fx.connections : {};

/** Seconds since the fixture's real-time layer last updated, at the scenario's moment (illustrative). */
export const LIVE_AGE_SECONDS = fx.LIVE_AGE_SECONDS;

/** The rider's saved trip starts here: the Area and Station tiers open on it when no station is named. */
export const HOME_STATION = fx.SAVED_TRIP.from;

/**
 * /map/timetable.json. Scenario: the trains still running at its moment and its real-time layer. Otherwise every
 * train on every calendar (the island reads the clock), and no real-time layer: live positions come from the
 * service's vehicles stream.
 */
export function timetablePayload(): TimetablePayload {
  if (!SCENARIO) return { now: null, data: timetableSlice(caltrainData, null), realtime: NO_REALTIME };
  const from = fx.NOW.slice(11, 16); // "17:57", local time in the scenario's offset
  return { now: fx.NOW, data: timetableSlice(caltrainData, fx.SERVICE_DATE, from), realtime: fx.realtime };
}
