import type { Alert, Connection, Departure, Train } from "./types";

// The fixture scenario from docs/data.md: Thursday, October 22, 2026, 5:57 PM, weekday schedule.
// Train times are the published weekday schedule. Tracks, delays, boarding status, connecting-agency
// times and alerts are illustrative. Stand-in until @caltrip/data's fixtures merge.

export const NOW = "2026-10-22T17:57:00-07:00";
export const LIVE_AGE_SECONDS = 8;

const sb = (number: string, service: Train["service"], departs: string, arrives: string): Train => ({
  number, service, direction: "sb",
  stops: [{ stationId: "san-francisco", departs }, { stationId: "palo-alto", departs: arrives, arrives }],
});
const nb = (number: string, service: Train["service"], departs: string): Train => ({
  number, service, direction: "nb", stops: [{ stationId: "san-jose-diridon", departs }],
});

export const TRAINS: Train[] = [
  sb("522", "express", "17:20", "17:59"),
  sb("150", "local", "17:25", "18:14"),
  sb("424", "limited", "17:48", "18:29"),
  sb("152", "local", "17:55", "18:44"),
  {
    number: "526", service: "express", direction: "sb",
    stops: [
      { stationId: "san-francisco", departs: "18:20" },
      { stationId: "22nd-street", departs: "18:24" },
      { stationId: "south-san-francisco", departs: "18:32" },
      { stationId: "millbrae", departs: "18:38" },
      { stationId: "san-mateo", departs: "18:43" },
      { stationId: "hillsdale", departs: "18:46" },
      { stationId: "redwood-city", departs: "18:53" },
      { stationId: "palo-alto", departs: "18:59", arrives: "18:59" },
    ],
  },
  sb("154", "local", "18:25", "19:14"),
  sb("428", "limited", "18:48", "19:29"),
  sb("156", "local", "18:55", "19:44"),
  sb("158", "local", "19:25", "20:14"),
  sb("160", "local", "19:55", "20:44"),
  sb("162", "local", "20:25", "21:14"),
  sb("164", "local", "20:55", "21:44"),
  nb("153", "local", "17:58"),
  nb("527", "express", "18:22"),
  nb("155", "local", "18:28"),
];

/** Illustrative live overlay, keyed by train number then station. */
export const LIVE: Record<string, Partial<Pick<Departure, "delayMinutes" | "track" | "trackChangedFrom" | "status">> & { at: string }> = {
  "526": { at: "san-francisco", track: "6", delayMinutes: 0 },
  "154": { at: "san-francisco", track: "4", delayMinutes: 4 },
  "428": { at: "san-francisco", delayMinutes: 0 },
  "153": { at: "san-jose-diridon", track: "4", trackChangedFrom: "2", status: "boarding" },
  "527": { at: "san-jose-diridon", track: "3" },
  "155": { at: "san-jose-diridon" },
};

export const SAVED_TRIP = { from: "san-francisco", to: "palo-alto" } as const;

export const ALERTS: Alert[] = [
  {
    id: "delay-154", severity: "minor",
    title: "Train 154 running 4 min late",
    body: "The 6:25 PM Local from San Francisco is 4 minutes behind schedule.",
    impact: "If you take the 154, you reach Palo Alto at 7:18 PM instead of 7:14 PM.",
    affects: { stationIds: ["san-francisco", "palo-alto"], trainNumbers: ["154"], routeIds: [] },
    startsAt: "2026-10-22T17:50:00-07:00", provenance: "illustrative",
  },
  {
    id: "diridon-construction", severity: "info",
    title: "Construction at San Jose Diridon through December",
    body: "Tracks change train by train while work continues. Each departure shows its own track; there is no station-wide change.",
    affects: { stationIds: ["san-jose-diridon"], trainNumbers: [], routeIds: [] },
    startsAt: "2026-10-01T00:00:00-07:00", endsAt: "2026-12-31T23:59:00-08:00", provenance: "illustrative",
  },
  {
    id: "fare-2027", severity: "planned",
    title: "Fares change on January 1, 2027",
    body: "Fares go up 25¢ for each zone after the first.",
    impact: "$8.50 → $9.00 on Jan 1 for San Francisco to Palo Alto.",
    affects: { stationIds: [], trainNumbers: [], routeIds: ["caltrain"] },
    startsAt: "2027-01-01T00:00:00-08:00", provenance: "illustrative",
  },
  {
    id: "holiday-train-2026", severity: "planned",
    title: "Holiday Train on December 5, 2026",
    body: "The Holiday Train runs on Saturday, December 5.",
    affects: { stationIds: [], trainNumbers: [], routeIds: ["caltrain"] },
    startsAt: "2026-12-05T00:00:00-08:00", provenance: "illustrative",
  },
];

export const CONNECTIONS: Record<string, Connection[]> = {
  "san-jose-diridon": [
    {
      agency: "VTA", abbr: "VTA", name: "VTA Light Rail · Green Line", kind: "lightrail",
      summary: "Every 15 min · last train 12:38 AM",
      directions: [{ to: "Winchester", times: ["18:05", "18:20", "18:35"] }, { to: "Old Ironsides", times: ["18:02", "18:17", "18:32"] }],
      href: "https://www.vta.org", provenance: "illustrative",
    },
    {
      agency: "VTA", abbr: "VTA", name: "VTA buses", kind: "bus",
      summary: "22 · 64A · 64B · 68 · Rapid 500 · 522 · 568",
      directions: [], href: "https://www.vta.org", provenance: "illustrative",
    },
    {
      agency: "ACE", abbr: "ACE", name: "ACE", kind: "rail",
      summary: "To Stockton 6:38 PM, the last of the day",
      directions: [{ to: "Stockton", times: ["18:38"] }], href: "https://acerail.com", provenance: "illustrative",
    },
    {
      agency: "Capitol Corridor", abbr: "CAP COR", name: "Capitol Corridor", kind: "rail",
      summary: "To Sacramento 6:40 PM",
      directions: [{ to: "Sacramento", times: ["18:40"] }], href: "https://www.capitolcorridor.org", provenance: "illustrative",
    },
    {
      agency: "Santa Cruz METRO", abbr: "HWY 17", name: "Highway 17 Express", kind: "bus",
      summary: "To Santa Cruz 6:20 PM",
      directions: [{ to: "Santa Cruz", times: ["18:20"] }], href: "https://www.scmtd.com", provenance: "illustrative",
    },
    { agency: "Amtrak", abbr: "AMTK", name: "Amtrak Coast Starlight", kind: "rail", summary: "Long-distance rail", directions: [], href: "https://www.amtrak.com", provenance: "illustrative" },
    { agency: "Amtrak", abbr: "AMTK", name: "Amtrak Thruway", kind: "bus", summary: "Connecting buses for Amtrak trains", directions: [], href: "https://www.amtrak.com", provenance: "illustrative" },
    { agency: "Greyhound", abbr: "GRHD", name: "Greyhound", kind: "bus", summary: "Intercity buses", directions: [], href: "https://www.greyhound.com", provenance: "illustrative" },
    { agency: "Monterey-Salinas Transit", abbr: "MST", name: "Monterey-Salinas Transit", kind: "bus", summary: "Buses to Monterey County", directions: [], href: "https://mst.org", provenance: "illustrative" },
  ],
};

export const FARES: Record<string, { cents: number; planned?: { cents: number; from: string } }> = {
  "san-francisco>palo-alto": { cents: 850, planned: { cents: 900, from: "2027-01-01" } },
};
