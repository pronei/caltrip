/**
 * What the browser client shows when `services/live` can't be reached: the
 * fixture scenario (Thursday 2026-10-22, 5:57 PM) in the service's payload
 * shapes. Train times are the published schedule; tracks, delays, boarding
 * and positions are the scenario's illustrative layer and say so. The header
 * is `source: "fixture"` and always stale: it is not about now.
 *
 * Plain literals from the scenario, no schedule import, so islands stay small.
 * Only the boards, vehicles and alerts the scenario defines; trips (the scenario has
 * 526 only as far as Palo Alto) and other stations have no fallback.
 */
import { alerts, diridonNorthbound, NOW, SERVICE_DATE, sfToPaloAlto, vehicles } from "../fixtures/scenario-2026-10-22.ts";
import type { Departure, Direction, Service } from "../types.ts";
import type { AlertsView, LiveAlert, LiveDeparture, LiveHeader, LiveView, ResolvedTopic, StationView, VehiclesView } from "./views.ts";

const HEADER: LiveHeader = { asOf: NOW, stale: true, source: "fixture" };
const OFFSET = NOW.slice(-6); // "-07:00": the scenario is in PDT
const at = (hhmm: string) => `${SERVICE_DATE}T${hhmm}:00${OFFSET}`;

/* The GTFS route each weekday service runs on (generated/caltrain.json › routes). */
const ROUTE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local Weekday", weekend: "Local Weekend", "south-county": "South County" };

const row = (d: Departure, direction: Direction): LiveDeparture => {
  // `arrives` in the scenario is at the rider's destination, not part of a station board.
  const { arrives: _arrives, ...rest } = d;
  return { ...rest, direction, scheduledAt: at(d.departs) };
};

const boards: Record<string, LiveDeparture[]> = {
  "san-francisco": sfToPaloAlto.map((d) => row(d, "sb")),
  "san-jose-diridon": diridonNorthbound.map((d) => row(d, "nb")),
};

/* As the service targets them: alerts touching the station, a train on the board, its route, or (naming nothing) the agency. */
const touches = (station: string, departures: LiveDeparture[]) => (a: LiveAlert) => {
  const { stationIds, trainNumbers, routeIds } = a.affects;
  if (!stationIds.length && !trainNumbers.length && !routeIds.length) return true;
  return (
    stationIds.includes(station) ||
    departures.some((d) => trainNumbers.includes(d.train)) ||
    departures.some((d) => routeIds.includes(ROUTE[d.service]))
  );
};

/** The fixture view for a topic, or `undefined` when the scenario has nothing for it. */
export function fixtureView(t: ResolvedTopic): LiveView | undefined {
  if (t.kind === "station") {
    const departures = boards[t.id];
    if (!departures) return undefined;
    const view: StationView = { ...HEADER, station: t.id, departures, alerts: (alerts as LiveAlert[]).filter(touches(t.id, departures)) };
    return view;
  }
  if (t.kind === "alerts") {
    // The line's alerts: every one in the scenario, unfiltered, by id.
    const view: AlertsView = { ...HEADER, alerts: [...(alerts as LiveAlert[])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) };
    return view;
  }
  if (t.kind === "vehicles") {
    const view: VehiclesView = { ...HEADER, vehicles: [...vehicles].sort((a, b) => a.train - b.train) };
    return view;
  }
  return undefined;
}
