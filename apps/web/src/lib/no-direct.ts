/**
 * Why a pair has no train. A module of its own so the islands that only need these words (SavedTrip on Now) don't pull
 * in the station bar and its pickers.
 */
export type Pair = { from: string; to: string };

const SOUTH_COUNTY = ["capitol", "blossom-hill", "morgan-hill", "san-martin", "gilroy"];

/** Only South County stations need a change, at San Jose Diridon. */
export const noDirect = (p: Pair) =>
  `No direct train between them in the published timetable.${SOUTH_COUNTY.includes(p.from) !== SOUTH_COUNTY.includes(p.to) ? " South County trains connect with the rest of the line at San Jose Diridon." : ""}`;
