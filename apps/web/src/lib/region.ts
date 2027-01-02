/**
 * A region as a setting: one object the shared screens read for what is here and where it lives. Built from the core's
 * registry (`@caltrip/data/core`) and the table below. A screen asks the object what the region has; none tests its id.
 * For build-time code: an island gets what it needs of it as props, and takes only the types from here.
 */
import { REGIONS } from "@caltrip/data/core";
import type { SystemId } from "@caltrip/data/network";
import type { TabId } from "@caltrip/ui";
import { homeSystem } from "./system";

type Entry = (typeof REGIONS)[number];

export interface SiteRegion {
  id: string;
  name: string;
  /** The name inside a sentence: "the Bay Area", "Sacramento". */
  said: string;
  /** "" for the region at the root, "/sac" for one that lives under its id. */
  prefix: string;
  /** The map's box: west, south, east, north. */
  box: Entry["bbox"];
  /** Its systems with data in the repo, in order. */
  systems: SystemId[];
  /** The railway with a corridor, numbered trains, a planner and fares here, if there is one. */
  main: SystemId | null;
  /** The systems whose stop times Caltrip publishes here. */
  timed: SystemId[];
  /** The header's tabs. */
  screens: TabId[];
  /** Where its screens fetch from. */
  files: { network: string; timetable: string; schedule: string; places: string };
  has: {
    /** The live service reports its systems. */
    live: boolean;
    /** Places can be searched on Stations. */
    search: boolean;
    /** The map has its Lines view. */
    linesView: boolean;
  };
  /** The switch offers it. Unlisted, its pages exist, ask not to be indexed, and keep nothing on the device. */
  listed: boolean;
}

/** What the registry doesn't say: how the site shows a region. */
export type Setting = Pick<SiteRegion, "main" | "timed" | "screens" | "has" | "listed"> & { root?: true; said?: string };

const SETTINGS: Record<string, Setting> = {
  bay: {
    root: true, said: "the Bay Area", main: "caltrain", timed: ["caltrain"],
    screens: ["now", "plan", "timetable", "stations", "map", "alerts"],
    has: { live: true, search: true, linesView: true },
    listed: true,
  },
  sac: {
    main: null, timed: ["sacrt"],
    screens: ["now", "stations", "map"],
    has: { live: false, search: false, linesView: false },
    // The one value that puts Sacramento in front of riders: it joins the switch, and every page gains its region's name.
    listed: false,
  },
};

/** The regions a test build lists on top, by id: `LIST_REGIONS=sac` (`pnpm build:e2e` makes one). The deploy never sets it. */
const LISTED_HERE = (import.meta.env?.LIST_REGIONS ?? "").split(",").filter(Boolean);

export function siteRegion(entry: Entry, { root, said, ...setting }: Setting): SiteRegion {
  const prefix = root ? "" : `/${entry.id}`;
  return {
    id: entry.id, name: entry.name, said: said ?? entry.name, prefix, box: entry.bbox, systems: entry.built as SystemId[],
    files: { network: `${prefix}/map/network.json`, timetable: `${prefix}/map/timetable.json`, schedule: `${prefix}/schedule/`, places: `${prefix}/places/` },
    ...setting,
  };
}

/** Every region with a system built, in the registry's order. */
export const SITE_REGIONS: readonly SiteRegion[] = REGIONS.filter((r) => r.built.length).map((r) => {
  const setting = SETTINGS[r.id];
  if (!setting) throw new Error(`Region ${r.id} has built systems and no row in lib/region.ts › SETTINGS.`);
  return siteRegion(r, { ...setting, listed: setting.listed || LISTED_HERE.includes(r.id) });
});

/** The regions the switch offers. */
export const listedRegions = (regions = SITE_REGIONS): SiteRegion[] => regions.filter((r) => r.listed);

/** Named in the registry with no system built yet: "Los Angeles", "San Diego". */
export const COMING: readonly string[] = REGIONS.filter((r) => !r.built.length).map((r) => r.name);

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The region whose page is at `path`: the one it is under, else the root's. */
export function regionAt(path: string, regions = SITE_REGIONS): SiteRegion {
  return regions.find((r) => r.prefix && under(path, r.prefix)) ?? regions.find((r) => !r.prefix)!;
}

/** `path` as it is inside its region: "/sac/map/" is "/map/". */
export const within = (region: SiteRegion, path: string): string => (region.prefix && under(path, region.prefix) ? path.slice(region.prefix.length) || "/" : path);

/** localStorage: the region whose page was opened last, once there are two to choose from (components/RegionStore.astro). */
export const REGION_KEY = "caltrip.region";

/**
 * A region's home, for a link drawn on `on`'s page. A bare "/" can send a rider on to the region kept on the device, so
 * from another region the root's link names its own.
 */
export const regionHref = (to: SiteRegion, on: SiteRegion): string => (to.prefix || to.id === on.id ? `${to.prefix}/` : `/?region=${to.id}`);

/** `getStaticPaths` of a screen under `pages/[region]/`: the regions under their own address that have it. */
export const regionPaths = (screen: TabId, regions = SITE_REGIONS) =>
  regions.filter((r) => r.prefix && r.screens.includes(screen)).map((region) => ({ params: { region: region.prefix.slice(1) }, props: { region } }));

/** Every page that is one system's: each region's home but the root's, whose home is its own page, and the systems after the first. */
export function systemPages(regions = SITE_REGIONS): { region: SiteRegion; system: SystemId; path: string }[] {
  return regions.flatMap((region) => region.systems.flatMap((system) => {
    const home = system === homeSystem(region);
    return home && !region.prefix ? [] : [{ region, system, path: home ? "" : `systems/${system}` }];
  }));
}
