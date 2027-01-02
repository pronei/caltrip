import type { SystemId } from "@caltrip/data/network";

/** Where a station's file is (lib/stationPane.ts): under its region's prefix, its system, then its id without the system's prefix. */
export const paneUrl = (s: { id: string; system: SystemId }): string => `/stations/pane/${s.system}/${s.id.slice(s.id.indexOf(":") + 1)}.json`;
