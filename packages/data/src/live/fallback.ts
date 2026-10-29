/**
 * What the browser client shows when `services/live` can't be reached: the
 * fixture scenario (Thursday 2026-10-22, 5:57 PM) in the service's payload
 * shapes. Train times are the published schedule; tracks, delays, boarding
 * and positions are the scenario's illustrative layer and say so. The header
 * is `source: "fixture"` and always stale: it is not about now.
 *
 * Plain literals from the scenario, no schedule import, so islands stay small.
 */
import { alerts, diridonNorthbound, NOW, SERVICE_DATE, sfToPaloAlto, train526Stops, vehicles } from "../fixtures/scenario-2026-10-22.ts";
import type { Departure, Direction } from "../types.ts";
import type { LiveAlert, LiveDeparture, LiveHeader, LiveView, ResolvedTopic, StationView, TripView, VehiclesView } from "./views.ts";

const HEADER: LiveHeader = { asOf: NOW, stale: true, source: "fixture" };
const OFFSET = NOW.slice(-6); // "-07:00": the scenario is in PDT
const at = (hhmm: string) => `${SERVICE_DATE}T${hhmm}:00${OFFSET}`;

const row = (d: Departure, direction: Direction): LiveDeparture => {
  // `arrives` in the scenario is at the rider's destination, not part of a station board.
  const { arrives: _arrives, ...rest } = d;
  return { ...rest, direction, scheduledAt: at(d.departs) };
};

/* Only the boards the scenario defines. */
const boards: Record<string, LiveDeparture[]> = {
  "san-francisco": sfToPaloAlto.map((d) => row(d, "sb")),
  "san-jose-diridon": diridonNorthbound.map((d) => row(d, "nb")),
};

const live = (a: (typeof alerts)[number]): LiveAlert => a;
const touches = (stationIds: string[], trains: number[]) => (a: LiveAlert) =>
  a.affects.stationIds.some((s) => stationIds.includes(s)) || a.affects.trainNumbers.some((n) => trains.includes(n)) || a.affects.routeIds.length > 0;

/** The fixture view for a topic, or `undefined` when the scenario has nothing for it. */
export function fixtureView(t: ResolvedTopic): LiveView | undefined {
  switch (t.kind) {
    case "station": {
      const departures = boards[t.id];
      if (!departures) return undefined;
      const view: StationView = {
        ...HEADER,
        station: t.id,
        departures,
        alerts: alerts.map(live).filter(touches([t.id], departures.map((d) => d.train))),
      };
      return view;
    }
    case "trip": {
      // The saved trip's train, San Francisco through Palo Alto: the span the
      // scenario covers. The run continues to San Jose Diridon.
      if (t.train !== 526) return undefined;
      const view: TripView = {
        ...HEADER,
        train: 526,
        service: "express",
        direction: "sb",
        serviceDate: SERVICE_DATE,
        runsToday: true,
        status: "scheduled",
        stops: [{ stationId: "san-francisco", departs: "18:20" }, ...train526Stops].map((s) => ({
          stationId: s.stationId,
          departs: s.departs,
          scheduledAt: at(s.departs),
          status: "upcoming",
          provenance: "schedule",
        })),
        position: null,
        alerts: alerts.map(live).filter(touches(["san-francisco", ...train526Stops.map((s) => s.stationId)], [526])),
      };
      return view;
    }
    case "vehicles": {
      const view: VehiclesView = { ...HEADER, vehicles: [...vehicles].sort((a, b) => a.train - b.train) };
      return view;
    }
  }
}
