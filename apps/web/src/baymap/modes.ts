// The map island's four modes, one module each, so each map page's first script holds only the one it renders:
//   Bay      ./bay.tsx          the pane of /map/ with nothing snapped                  shipped by islands/BayMapBay.tsx
//   Lines    ./lines/lines.tsx  the diagram's region and its size, at /map/lines/       shipped by islands/BayMapLines.tsx
//   Area     ./area.tsx         a snapped station's pane, with ./ConnectionsLive.tsx    shipped by islands/BayMapArea.tsx
//   Station  ./station.tsx      the platforms view, with ./platform.ts and ../map/plans shipped by islands/BayMapStation.tsx
// The page's entry hands the island its own mode; after hydration the island calls loadModes for the other three, which
// are usually there before a rider switches (until then the island shows the kit's Skeleton in their place).
// What belongs where: a part only one mode shows goes in that mode's module (or a file only it imports). A part that
// both the Bay's and the Area's first paint need (the glance, the picked card, the trains list) is imported by both
// modules, so it is one shared chunk, and the Station page doesn't carry it: the core reads the glance and the next
// stop from `pane` on whichever of the two has arrived (./pane/part.ts). The core never imports a mode's module or
// ./pane/{Glance,Picked,TrainsNow}, and each entry imports only its own mode. Lines shows the Bay's pane, so on
// /map/lines/ the pane arrives with the Bay mode after hydration; the drawing itself is the page's HTML (./lines/).
import type { ComponentType } from "react";
import type { AreaSheetProps, areaHeader } from "./area";
import type { BaySheetProps, bayHeader } from "./bay";
import type { linesKit } from "./bay";
import type { LinesGlance, LinesPaneProps, LinesViewProps } from "./lines/lines";
import type { PanePart } from "./pane/part";
import type { StationViewProps } from "./station";

/**
 * `pane`: the glance and next stop both the Bay and the Area need (./pane/part.ts), from whichever mode has arrived.
 * `kit`: the parts of the Bay's pane the Lines pane's strip and station card draw with (WP31), handed over so the Lines
 * view's lazy part imports none of their modules.
 */
export type BayMode = { BaySheet: ComponentType<BaySheetProps>; bayHeader: typeof bayHeader; pane: PanePart; kit: typeof linesKit };
/** On Lines the pane is the Bay's, with `LinesPane`'s station card at its top and its strip in place of its lists (WP31). */
export type LinesMode = { LinesView: ComponentType<LinesViewProps>; LinesGlance: typeof LinesGlance; LinesPane: ComponentType<LinesPaneProps> };
export type AreaMode = { AreaSheet: ComponentType<AreaSheetProps>; areaHeader: typeof areaHeader; pane: PanePart };
export type StationMode = { StationView: ComponentType<StationViewProps> };
export type Modes = { bay?: BayMode; lines?: LinesMode; area?: AreaMode; station?: StationMode };

/** The id of each pane's heading over its system switches: the phone's Systems button moves focus there. */
export const SYSTEMS_HEADING = { bay: "bay-systems", area: "area-systems" } as const;

type Loaders = { [K in keyof Modes]-?: () => Promise<NonNullable<Modes[K]>> };

/** Each mode from its own dynamic import: its own chunk, named after its module. Read at call time, so tests can spy. */
export const loaders: Loaders = {
  bay: () => import("./bay").then((m) => m.bay),
  lines: () => import("./lines/lines").then((m) => m.lines),
  area: () => import("./area").then((m) => m.area),
  station: () => import("./station").then((m) => m.station),
};

const MODES = ["bay", "lines", "area", "station"] as const;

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
