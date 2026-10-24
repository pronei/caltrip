/**
 * The fixture scenario every screen and the design canvas use: Thursday,
 * October 22, 2026, 5:57 PM, weekday schedule, saved trip San Francisco → Palo Alto.
 *
 * Train times are the real published weekday schedule (GTFS feed 20260922);
 * `test/scenario.test.ts` checks every one against `generated/caltrain.json`.
 * Tracks, delays, statuses, vehicle positions, alerts and connecting-agency times
 * are illustrative and carry `provenance: "illustrative"`.
 *
 * Plain literals, no schedule import, so islands can use it without pulling in the GTFS.
 */
import type { Alert, Connection, Departure, FareChange, RealtimeSnapshot, SavedTrip, TrainStop, VehiclePosition } from "../types.ts";

export const NOW = "2026-10-22T17:57:00-07:00";
export const SERVICE_DATE = "2026-10-22";
export const DAY_TYPE = "weekday" as const;
export const SAVED_TRIP = { from: "san-francisco", to: "palo-alto" } as const;

// ── Real-time layer (all illustrative) ───────────────────────────────────────

export const vehicles: VehiclePosition[] = [
  // Southbound
  { train: 152, lat: 37.769257, lon: -122.398123, bearing: 135, between: ["san-francisco", "22nd-street"], fraction: 0.4, asOf: NOW, provenance: "illustrative" },
  { train: 424, lat: 37.703592, lon: -122.401819, bearing: 180, between: ["22nd-street", "south-san-francisco"], fraction: 0.5, asOf: NOW, provenance: "illustrative" },
  { train: 150, lat: 37.542454, lon: -122.301545, bearing: 131, between: ["hillsdale", "hillsdale"], fraction: 0, asOf: NOW, provenance: "illustrative" },
  { train: 522, lat: 37.457499, lon: -122.186623, bearing: 129, between: ["redwood-city", "palo-alto"], fraction: 0.667, asOf: NOW, provenance: "illustrative" },
  { train: 148, lat: 37.382724, lon: -122.04307, bearing: 113, between: ["mountain-view", "sunnyvale"], fraction: 0.75, asOf: NOW, provenance: "illustrative" },
  { train: 420, lat: 37.334684, lon: -121.904795, bearing: 137, between: ["santa-clara", "san-jose-diridon"], fraction: 0.857, asOf: NOW, provenance: "illustrative" },
  // Northbound
  { train: 153, lat: 37.329694, lon: -121.903208, bearing: 356, between: ["san-jose-diridon", "san-jose-diridon"], fraction: 0, asOf: NOW, provenance: "illustrative" },
  { train: 425, lat: 37.378908, lon: -122.031514, bearing: 293, between: ["sunnyvale", "sunnyvale"], fraction: 0, asOf: NOW, provenance: "illustrative" },
  { train: 151, lat: 37.45102, lon: -122.176272, bearing: 309, between: ["palo-alto", "menlo-park"], fraction: 0.667, asOf: NOW, provenance: "illustrative" },
  { train: 523, lat: 37.551313, lon: -122.308594, bearing: 338, between: ["hillsdale", "san-mateo"], fraction: 0.333, asOf: NOW, provenance: "illustrative" },
  { train: 149, lat: 37.630492, lon: -122.411621, bearing: 336, between: ["san-bruno", "san-bruno"], fraction: 0, asOf: NOW, provenance: "illustrative" },
];

export const alerts: Alert[] = [
  {
    id: "delay-154",
    severity: "minor",
    title: "Train 154 is running about 4 minutes late",
    body: "Local 154 from San Francisco is expected about 4 minutes behind schedule.",
    affects: { stationIds: [], trainNumbers: [154], routeIds: ["Local Weekday"] },
    impact: "The 6:25 Local reaches Palo Alto around 7:18 instead of 7:14.",
    startsAt: NOW,
    provenance: "illustrative",
  },
  {
    id: "construction-diridon",
    severity: "info",
    title: "Construction at San Jose Diridon through December",
    body: "Some trains use a different track at San Jose Diridon. Check the track shown for your train.",
    affects: { stationIds: ["san-jose-diridon"], trainNumbers: [], routeIds: [] },
    startsAt: "2026-10-22T00:00:00-07:00",
    endsAt: "2026-12-31T23:59:00-08:00",
    provenance: "illustrative",
  },
  {
    id: "fare-change-2027",
    severity: "planned",
    title: "Fares change on January 1, 2027",
    body: "Fares go up 25¢ for each zone after the first.",
    affects: { stationIds: [], trainNumbers: [], routeIds: ["Express", "Limited", "Local Weekday", "Local Weekend", "South County"] },
    impact: "Your fare goes from $8.50 to $9.00 on Jan 1",
    startsAt: "2027-01-01T00:00:00-08:00",
    provenance: "illustrative",
  },
  {
    id: "holiday-train-2026",
    severity: "planned",
    title: "Holiday Train on December 5",
    body: "The Holiday Train runs on Saturday, December 5, 2026.",
    affects: { stationIds: [], trainNumbers: [], routeIds: [] },
    startsAt: "2026-12-05T00:00:00-08:00",
    endsAt: "2026-12-05T23:59:00-08:00",
    provenance: "illustrative",
  },
];

/** What the 511 client returns in replay mode for this scenario. */
export const realtime: RealtimeSnapshot = {
  asOf: NOW,
  provenance: "illustrative",
  serviceDate: SERVICE_DATE,
  trips: [
    { train: 526, stops: [{ stationId: "san-francisco", delayMinutes: 0, track: "6" }] },
    { train: 154, stops: [{ stationId: "san-francisco", delayMinutes: 4, track: "4" }] },
    { train: 428, stops: [{ stationId: "san-francisco", delayMinutes: 0 }] },
    { train: 153, stops: [{ stationId: "san-jose-diridon", track: "4", trackChangedFrom: "2", boarding: true }] },
    { train: 527, stops: [{ stationId: "san-jose-diridon", track: "3" }] },
  ],
  vehicles,
  alerts,
};

// ── Boards: schedule + the layer above, as `departures()` returns them ───────

/** San Francisco → Palo Alto at 5:57, with the trains that left in the last 40 minutes. */
export const sfToPaloAlto: Departure[] = [
  { train: 522, service: "express", departs: "17:20", arrives: "17:59", status: "departed", provenance: "schedule" },
  { train: 150, service: "local", departs: "17:25", arrives: "18:14", status: "departed", provenance: "schedule" },
  { train: 424, service: "limited", departs: "17:48", arrives: "18:29", status: "departed", provenance: "schedule" },
  { train: 152, service: "local", departs: "17:55", arrives: "18:44", status: "departed", provenance: "schedule" },
  { train: 526, service: "express", departs: "18:20", arrives: "18:59", delayMinutes: 0, track: "6", status: "scheduled", provenance: "illustrative" },
  { train: 154, service: "local", departs: "18:25", arrives: "19:14", delayMinutes: 4, track: "4", status: "scheduled", provenance: "illustrative" },
  { train: 428, service: "limited", departs: "18:48", arrives: "19:29", delayMinutes: 0, status: "scheduled", provenance: "illustrative" },
  { train: 156, service: "local", departs: "18:55", arrives: "19:44", status: "scheduled", provenance: "schedule" },
  { train: 158, service: "local", departs: "19:25", arrives: "20:14", status: "scheduled", provenance: "schedule" },
  { train: 160, service: "local", departs: "19:55", arrives: "20:44", status: "scheduled", provenance: "schedule" },
  { train: 162, service: "local", departs: "20:25", arrives: "21:14", status: "scheduled", provenance: "schedule" },
  { train: 164, service: "local", departs: "20:55", arrives: "21:44", status: "scheduled", provenance: "schedule" },
];

/** The Now screen: the hero (526) and "Also leaving" (154, 428). */
export const nowRows: Departure[] = sfToPaloAlto.filter((d) => d.status !== "departed").slice(0, 3);

/** San Jose Diridon, northbound, at 5:57. */
export const diridonNorthbound: Departure[] = [
  { train: 153, service: "local", departs: "17:58", track: "4", trackChangedFrom: "2", status: "boarding", provenance: "illustrative" },
  { train: 527, service: "express", departs: "18:22", track: "3", status: "scheduled", provenance: "illustrative" },
  { train: 155, service: "local", departs: "18:28", status: "scheduled", provenance: "schedule" },
];

/** Train 526's stops after San Francisco through Palo Alto. */
export const train526Stops: TrainStop[] = [
  { stationId: "22nd-street", departs: "18:24" },
  { stationId: "south-san-francisco", departs: "18:32" },
  { stationId: "millbrae", departs: "18:38" },
  { stationId: "san-mateo", departs: "18:43" },
  { stationId: "hillsdale", departs: "18:46" },
  { stationId: "redwood-city", departs: "18:53" },
  { stationId: "palo-alto", departs: "18:59" },
];

export const savedTrip: SavedTrip = {
  ...SAVED_TRIP,
  departure: nowRows[0]!,
  stops: train526Stops,
  fare: { amount: 8.5, currency: "USD", zones: 3, provenance: "schedule" },
};

export const fareChange: FareChange = {
  effective: "2027-01-01",
  rule: "+25¢ per zone after the first",
  ...SAVED_TRIP,
  before: 8.5,
  after: 9.0,
  provenance: "illustrative",
};

// ── Connections at San Jose Diridon (times illustrative) ─────────────────────

export const diridonConnections: Connection[] = [
  {
    agency: "VTA",
    name: "VTA Light Rail · Green Line",
    kind: "lightrail",
    summary: "Every 15 min · last train 12:38 AM",
    directions: [
      { to: "Winchester", times: ["18:05", "18:20", "18:35"] },
      { to: "Old Ironsides", times: ["18:02", "18:17", "18:32"] },
    ],
    href: "https://www.vta.org",
    provenance: "illustrative",
  },
  {
    agency: "VTA",
    name: "VTA buses",
    kind: "bus",
    summary: "22 · 64A · 64B · 68 · Rapid 500 · 522 · 568",
    directions: [],
    href: "https://www.vta.org",
    provenance: "illustrative",
  },
  {
    agency: "ACE",
    name: "ACE to Stockton",
    kind: "rail",
    summary: "Last train of the day 6:38 PM",
    directions: [{ to: "Stockton", times: ["18:38"] }],
    href: "https://acerail.com",
    provenance: "illustrative",
  },
  {
    agency: "Capitol Corridor",
    name: "Capitol Corridor to Sacramento",
    kind: "rail",
    summary: "Next 6:40 PM",
    directions: [{ to: "Sacramento", times: ["18:40"] }],
    href: "https://www.capitolcorridor.org",
    provenance: "illustrative",
  },
  {
    agency: "Santa Cruz METRO",
    name: "Highway 17 Express to Santa Cruz",
    kind: "bus",
    summary: "Next 6:20 PM",
    directions: [{ to: "Santa Cruz", times: ["18:20"] }],
    href: "https://www.scmtd.com",
    provenance: "illustrative",
  },
];

// ── Facts for copy (sourced in the brief) ────────────────────────────────────

export const facts = {
  electricServiceSince: "2024-09-21",
  fareZones: 6,
  clipper: "Tap on before you board and tap off when you arrive.",
  heritage: "The oldest continually operating railroad west of the Mississippi, since 1863.",
  heritageSince: 1863,
} as const;

export const scenario = {
  now: NOW,
  serviceDate: SERVICE_DATE,
  dayType: DAY_TYPE,
  savedTrip,
  realtime,
  boards: { sfToPaloAlto, diridonNorthbound },
  nowRows,
  fareChange,
  connections: { "san-jose-diridon": diridonConnections },
  alerts,
  vehicles,
  facts,
} as const;
