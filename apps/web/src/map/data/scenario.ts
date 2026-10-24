// The fixture scenario from docs/data.md, as far as the map uses it. Times are the published weekday timetable
// (they match the Caltrain GTFS, feed 20260922, exactly); tracks, delays, boarding status and connecting-agency
// times are illustrative and are labelled so wherever they show. Replace with @caltrip/data's scenario when it merges.
import type { Connection } from "./types";

/** Thursday, October 22, 2026, 5:57 PM in San Francisco: the moment every screen shows. */
export const SCENARIO_NOW = "2026-10-22T17:57:00-07:00";
/** The same moment as seconds after midnight of the service day. */
export const SCENARIO_SECONDS = 17 * 3600 + 57 * 60;
/** The rider's saved trip, San Francisco → Palo Alto. The map's Area and Station tiers open on its origin. */
export const SAVED_TRIP = { from: "san-francisco", to: "palo-alto" } as const;

/** Illustrative delays: 154 runs four minutes late. */
export const DELAYS: Record<string, number> = { "154": 4 };

/** Illustrative tracks per station and train: San Francisco for the saved trip, San Jose Diridon northbound. */
export const TRACKS: Record<string, Record<string, { track: string; changedFrom?: string }>> = {
  "san-francisco": { "526": { track: "6" }, "154": { track: "4" } },
  "san-jose-diridon": { "153": { track: "4", changedFrom: "2" }, "527": { track: "3" } },
};

/** San Jose Diridon's construction (docs/data.md): per-train track changes through December, no sitewide banner. */
export const NOTICES: Record<string, string> = {
  "san-jose-diridon": "Construction through December: some trains use a different track.",
};

/** Connecting services at San Jose Diridon with illustrative next departures, merged into the GTFS cards by name. */
export const CONNECTION_TIMES: Record<string, Partial<Connection>[]> = {
  "san-jose-diridon": [
    {
      name: "VTA Light Rail · Green Line",
      summary: "Every 15 min",
      directions: [
        { to: "Winchester", times: ["18:05", "18:20", "18:35"] },
        { to: "Old Ironsides", times: ["18:02", "18:17", "18:32"] },
      ],
      note: "Last train 12:38 AM",
    },
    { name: "ACE", directions: [{ to: "Stockton", times: ["18:38"] }], note: "Last train of the day" },
    { name: "Capitol Corridor", directions: [{ to: "Sacramento", times: ["18:40"] }] },
    {
      // Santa Cruz METRO's feed is not in 511, so this card has no GTFS route behind it and no line on the map.
      agency: "Santa Cruz METRO",
      abbr: "HWY 17",
      kind: "bus",
      name: "Highway 17 Express",
      summary: "To Santa Cruz",
      routes: ["17"],
      directions: [{ to: "Santa Cruz", times: ["18:20"] }],
      href: "https://www.scmtd.com",
    },
  ],
};

/**
 * Platform plans for the Station tier, in the kit PlatformPlan's terms (tracks numbered from the top). Stations
 * without one get a platform per direction, as the timetable lists them (sheets.tsx). San Jose Diridon's is the
 * fixture's and is illustrative: four tracks on two islands, the one at tracks 1–2 closed for construction (which is
 * why 153 moved from track 2 to 4), the tunnel to the platforms, and the depot, plaza and VTA stop beyond track 1.
 */
export const PLANS: Record<string, { tracks: number; platforms: { after: number; label?: string }[]; closed?: number[]; landmarks?: { label: string; side: "top" | "bottom"; at: number }[]; tunnelAt?: number }> = {
  "san-jose-diridon": {
    tracks: 4,
    platforms: [{ after: 1 }, { after: 3 }],
    closed: [0],
    landmarks: [
      { label: "Depot", side: "top", at: 0.3 },
      { label: "Plaza", side: "top", at: 0.52 },
      { label: "VTA light rail", side: "top", at: 0.9 },
    ],
    tunnelAt: 0.4,
  },
};
