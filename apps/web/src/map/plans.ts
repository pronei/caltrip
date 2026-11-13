// Platform plans for the Station tier, in the kit PlatformPlan's terms. San Jose Diridon's is the fixture
// scenario's and is illustrative: a schematic, not a survey. Every other station gets one track per direction, as
// the timetable lists its platforms, with no invented track numbers.
import type { PlatformPlanProps } from "@caltrip/ui";

export type PlanLayout = Pick<PlatformPlanProps, "tracks" | "platforms" | "closed" | "closedTracks" | "landmarks" | "tunnelAt" | "trackLabels"> & {
  /** Illustrative tracks for trains that end here (the board, which lists departures, has none for them). */
  arrivals?: Record<number, number>;
};

/**
 * San Jose Diridon (illustrative, issue #26): nine tracks as rows, west at the top and north to the right; a side
 * platform by Track 1 and four islands; the pedestrian tunnel with a ramp on every platform; the depot, the plaza
 * and the VTA stop on the west side. Track 2 is closed for construction, which is why 153 boards on Track 4
 * instead (the fixture's track change); 420 comes in on Track 5.
 */
export const PLANS: Record<string, PlanLayout> = {
  "san-jose-diridon": {
    tracks: 9,
    platforms: [{ after: 0 }, { after: 2 }, { after: 4 }, { after: 6 }, { after: 8 }],
    closedTracks: [2],
    tunnelAt: 0.4,
    landmarks: [
      { label: "Depot", side: "top", at: 0.3 },
      { label: "Plaza", side: "top", at: 0.55 },
      { label: "VTA", side: "top", at: 0.85 },
    ],
    arrivals: { 420: 5 },
  },
};

/** A station without a published plan: a track and a side platform per direction. */
export const BY_DIRECTION: PlanLayout = {
  tracks: 2,
  trackLabels: { 1: "Northbound", 2: "Southbound" },
  platforms: [{ after: 0, label: "Northbound platform" }, { after: 2, label: "Southbound platform" }],
};
