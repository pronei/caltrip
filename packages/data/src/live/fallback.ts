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
 *
 * The network view is the scenario's Caltrain trains on Caltrain's line and every
 * other system silent; a station's connections list its systems with no times.
 * The few figures that needs from the network file are literals here, checked
 * against it by test/live-network.test.ts.
 */
import { alerts, diridonNorthbound, NOW, SERVICE_DATE, sfToPaloAlto, vehicles } from "../fixtures/scenario-2026-10-22.ts";
import type { Departure, Direction, Service } from "../types.ts";
import { SYSTEMS, type SystemId } from "../network/types.ts";
import type {
  AlertsView,
  ConnectionsView,
  LiveAlert,
  LiveDeparture,
  LiveHeader,
  LiveView,
  NetworkSystemStatus,
  NetworkVehicle,
  NetworkView,
  ResolvedTopic,
  StationView,
  VehiclesView,
} from "./views.ts";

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

/** Metres along Caltrain's line (network.json) of the stations the scenario's trains are at or between. */
export const CALTRAIN_ALONG_M: Record<string, number> = {
  "san-francisco": 0,
  "22nd-street": 2588,
  "south-san-francisco": 14619,
  "san-bruno": 17662,
  "san-mateo": 28357,
  hillsdale: 31847,
  "redwood-city": 40705,
  "menlo-park": 46243,
  "palo-alto": 48299,
  "mountain-view": 57711,
  sunnyvale: 62133,
  "santa-clara": 71159,
  "san-jose-diridon": 75293,
};

/** Each Caltrain station's connecting systems and their station there (network.json › interchanges, nearest station). */
export const CONNECTING: Record<string, { system: SystemId; station: string; name: string }[]> = {
  "22nd-street": [{ system: "muni", station: "muni:17354", name: "Third Street & 23rd St" }],
  bayshore: [{ system: "muni", station: "muni:17396", name: "Bayshore Blvd & Sunnydale Ave" }],
  millbrae: [{ system: "bart", station: "bart:millbrae-bart", name: "Millbrae BART" }],
  "mountain-view": [{ system: "vta", station: "vta:mountain-view-station", name: "Mountain View Station" }],
  "san-francisco": [{ system: "muni", station: "muni:15239", name: "King St & 4th St" }],
  "san-jose-diridon": [
    { system: "vta", station: "vta:san-jose-diridon-station", name: "San Jose Diridon Station" },
    { system: "rail", station: "rail:san-jose-diridon-station", name: "San Jose Diridon Station" },
  ],
  "santa-clara": [{ system: "rail", station: "rail:santa-clara-caltrain", name: "Santa Clara Caltrain" }],
  tamien: [{ system: "vta", station: "vta:ps-tamn", name: "Tamien Station" }],
};

const SILENT = "No live data right now";

function networkView(): NetworkView {
  const placed: NetworkVehicle[] = [];
  for (const v of vehicles) {
    const [a, b] = v.between;
    const am = CALTRAIN_ALONG_M[a];
    const bm = CALTRAIN_ALONG_M[b];
    if (am === undefined || bm === undefined) continue;
    const x: NetworkVehicle = { id: String(v.train), system: "caltrain", line: "caltrain", alongM: Math.round(am + v.fraction * (bm - am)), asOf: v.asOf, source: "reported", provenance: "illustrative" };
    if (a === b) {
      x.standing = a;
      // Standing: the scenario's heading says which way (Caltrain's line starts at San Francisco).
      if (v.bearing !== undefined && (v.bearing > 270 || v.bearing < 90)) x.reverse = true;
    } else if (bm < am) x.reverse = true;
    placed.push(x);
  }
  placed.sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  const systems: NetworkSystemStatus[] = SYSTEMS.map((system) =>
    system === "caltrain"
      ? { system, feed: "fixture", positions: "reported", asOf: HEADER.asOf, stale: true, vehicles: placed.length }
      : { system, feed: "fixture", positions: "none", asOf: null, stale: true, vehicles: 0, note: SILENT },
  );
  return { ...HEADER, everySeconds: 60, systems, vehicles: placed };
}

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
  if (t.kind === "network") return networkView();
  if (t.kind === "connections") {
    const view: ConnectionsView = {
      ...HEADER,
      station: t.id,
      systems: (CONNECTING[t.id] ?? []).map((c) => ({ ...c, feed: "fixture", stale: true, asOf: null, departures: [], note: SILENT })),
    };
    return view;
  }
  return undefined;
}
