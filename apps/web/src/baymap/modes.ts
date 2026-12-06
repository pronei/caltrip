// The map island's three modes, one module each, so each map page's first script holds only the one it renders:
//   Bay      ./bay.tsx      the pane of /map/ with nothing snapped                     shipped by islands/BayMapBay.tsx
//   Area     ./area.tsx     a snapped station's pane, with ./ConnectionsLive.tsx       shipped by islands/BayMapArea.tsx
//   Station  ./station.tsx  the platforms view, with ./platform.ts and ../map/plans     shipped by islands/BayMapStation.tsx
// The page's entry hands the island its own mode; after hydration the island calls loadModes for the other two, which
// are usually there before a rider switches (until then the island shows the kit's Skeleton in their place).
// What belongs where: a part only one mode shows goes in that mode's module (or a file only it imports). A part that
// both the Bay's and the Area's first paint need (the glance, the picked card, the trains list) stays in the core:
// islands/BayMap.tsx and ./pane. The core never imports a mode's module, and each entry imports only its own.
import type { ComponentType } from "react";
import type { AreaSheetProps, areaHeader } from "./area";
import type { BaySheetProps, bayHeader } from "./bay";
import type { ConnectionsLiveProps } from "./ConnectionsLive";
import type { StationViewProps } from "./station";

export type BayMode = { BaySheet: ComponentType<BaySheetProps>; bayHeader: typeof bayHeader };
export type AreaMode = { AreaSheet: ComponentType<AreaSheetProps>; areaHeader: typeof areaHeader; ConnectionsLive: ComponentType<ConnectionsLiveProps> };
export type StationMode = { StationView: ComponentType<StationViewProps> };
export type Modes = { bay?: BayMode; area?: AreaMode; station?: StationMode };

/** The id of each pane's heading over its system switches: the phone's Systems button moves focus there. */
export const SYSTEMS_HEADING = { bay: "bay-systems", area: "area-systems" } as const;

type Loaders = { [K in keyof Modes]-?: () => Promise<NonNullable<Modes[K]>> };

/** Each mode from its own dynamic import: its own chunk, named after its module. Read at call time, so tests can spy. */
export const loaders: Loaders = {
  bay: () => import("./bay").then((m) => m.bay),
  area: () => import("./area").then((m) => m.area),
  station: () => import("./station").then((m) => m.station),
};

const MODES = ["bay", "area", "station"] as const;

/** The modes this page did not ship with, each from its own dynamic import. Resolves with whatever loaded; a failed import leaves that mode absent. */
export async function loadModes(have: Modes): Promise<Modes> {
  const got = await Promise.all(
    MODES.filter((k) => !have[k]).map((k) =>
      loaders[k]().then(
        (mode): Modes => ({ [k]: mode }),
        (err): Modes => {
          console.warn(`The map's ${k} view could not load:`, err);
          return {};
        },
      ),
    ),
  );
  return Object.assign({ ...have }, ...got);
}
