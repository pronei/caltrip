/** The station pane's address and its station's file: pure, in the page's first script. */
import type { SystemId } from "@caltrip/data/network";

/** Where a station's file is (lib/stationPane.ts): its system, then its id without the system's prefix. */
export const paneUrl = (s: { id: string; system: SystemId }): string => `/stations/pane/${s.system}/${s.id.slice(s.id.indexOf(":") + 1)}.json`;
