// Platform plans for the Station tier, in the kit PlatformPlan's terms. San Jose Diridon's is the fixture
// scenario's and is illustrative: a schematic, not a survey. Every other station gets one track per direction, as
// the timetable lists its platforms, with no invented track numbers.
import type { PlatformPlanProps } from "@caltrip/ui";

export type PlanLayout = Pick<PlatformPlanProps, "tracks" | "platforms" | "closed" | "closedTracks" | "landmarks" | "tunnelAt" | "trackLabels"> & {
  /** Illustrative tracks for trains that end here (the board, which lists departures, has none for them). */
  arrivals?: Record<number, number>;
};

export const PLANS: Record<string, PlanLayout> = {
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

/** A station without a published plan: a track and a side platform per direction. */
export const BY_DIRECTION: PlanLayout = {
  tracks: 2,
  trackLabels: { 1: "Northbound", 2: "Southbound" },
  platforms: [{ after: 0, label: "Northbound platform" }, { after: 2, label: "Southbound platform" }],
};
