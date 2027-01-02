/**
 * Where each system's schedule comes from, and which of a feed's routes are that system's. For the scripts that build
 * data only: no page imports it. tools/map reads it under Node's type stripping, so it uses only erasable TypeScript
 * and imports nothing at runtime.
 */

export type Source =
  /** A 511 download by its id, and the agencies in it that make up the system. */
  | { kind: "511"; feed: string; operators: string[] }
  /** An agency's own public GTFS zip; needs no key. */
  | { kind: "url"; url: string };

export interface SystemSource {
  /** A registry id. */
  system: string;
  source: Source;
  /** The GTFS route types that are this system's. Left out, routes of every type are. */
  routeTypes?: string[];
  /** Only the routes with these short names. */
  shortNames?: string[];
  /** Routes to leave out, by name. */
  skip?: RegExp;
  /** What makes one line: routes sharing a colour, or the whole system. Left out, each route is a line. "color" is the regional reader's. */
  groupBy?: "color" | "system";
  /** Lines are named by the route's long name. */
  name?: "long";
  /** Its trips are written out as a timetable. */
  timetable?: boolean;
  /**
   * Its feed has a row per platform and no stations: stops whose names are the same without `ending`, and which lie
   * within `withinM` metres of each other, are one station, called by the name without it.
   */
  byName?: { ending: RegExp; withinM: number };
  /** Its two directions use different streets somewhere, so direction 1's track is read beside the line's own. */
  bothWays?: boolean;
  /** `false` when its headsigns aren't written for riders ("BLUE LINE TO CRC"): a direction is then called by where its longest trip ends. */
  headsigns?: false;
}

// Route types are GTFS's basic ones and their extended equivalents (rail 100s, metro 400s, tram 900s, ferry 1200),
// so an agency that switches between the two doesn't vanish; buses (3, 700s) never qualify.
const RAIL = ["2", "100", "102", "106"];
const TRAM = ["0", "900"];

/** Coaster and Sprinter share one feed. Their route types tell them apart: Coaster publishes rail (2), Sprinter tram (0). */
const NCTD_GTFS_URL = "https://lfportal.nctd.org/staticGTFS/google_transit.zip";

/** SacRT ends a stop's name with the way its trains head: "Sunrise Station (EB)". */
const HEADING = /\s*\((NB|SB|EB|WB)\)$/i;

/** One entry per registered system, in the registry's order. */
export const SOURCES: readonly SystemSource[] = [
  // Caltrain's download holds its own routes and no others, so none is left out for its type.
  { system: "caltrain", source: { kind: "511", feed: "CT", operators: ["CT"] }, groupBy: "system" },
  { system: "bart", source: { kind: "511", feed: "RG", operators: ["BA"] }, routeTypes: ["1", "2", "400", "401"], groupBy: "color" },
  // VTA's special-event services (Event-Green, Event-Orange, Event-Special) run on the regular lines' track.
  { system: "vta", source: { kind: "511", feed: "RG", operators: ["SC"] }, routeTypes: TRAM, skip: /^event\b/i },
  { system: "muni", source: { kind: "511", feed: "RG", operators: ["SF"] }, routeTypes: TRAM, shortNames: ["J", "K", "L", "M", "N", "T"] },
  // Ferries and regional rail publish codes as short names ("VJO", "CC"): their long names are what riders read.
  { system: "ferry", source: { kind: "511", feed: "RG", operators: ["SB", "GF"] }, routeTypes: ["4", "1200"], timetable: true, name: "long" },
  { system: "rail", source: { kind: "511", feed: "RG", operators: ["CE", "AM"] }, routeTypes: RAIL, timetable: true, name: "long" },

  // Outside the Bay: the `system` command reads any of these, and the `region` command those a region has built. Each address and route filter was checked on 2027-01-01.
  { system: "metrolink", source: { kind: "url", url: "https://metrolinktrains.com/globalassets/about/gtfs/gtfs.zip" }, routeTypes: RAIL },
  { system: "trolley", source: { kind: "url", url: "https://www.sdmts.com/google_transit_files/google_transit.zip" }, routeTypes: TRAM },
  { system: "coaster", source: { kind: "url", url: NCTD_GTFS_URL }, routeTypes: RAIL },
  { system: "sprinter", source: { kind: "url", url: NCTD_GTFS_URL }, routeTypes: TRAM },
  { system: "sacrt", source: { kind: "url", url: "https://apps.sacrt.com/gtfs/srtd/google_transit.zip" }, routeTypes: TRAM, byName: { ending: HEADING, withinM: 250 }, bothWays: true, headsigns: false },
];

export function sourceOf(system: string): SystemSource | undefined {
  return SOURCES.find((s) => s.system === system);
}
