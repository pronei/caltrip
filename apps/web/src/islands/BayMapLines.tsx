// The map island's entry for /map/lines/: the core (./BayMap) with the Lines mode, the only mode in this page's first
// script. Import nothing else here. Code for the Lines view goes in ../baymap/lines/lines.tsx; the drawing itself is
// the page's HTML (BayMapPage.astro renders it as this island's children), and ../baymap/lines/live.tsx draws it again
// after hydration when it must. The Bay, Area and Station modes arrive after hydration (../baymap/modes.ts); the
// pane here is the Bay's.
import type { ReactNode } from "react";
import { lines } from "../baymap/lines/lines";
import BayMap, { type BayMapProps } from "./BayMap";

export default function BayMapLines(p: BayMapProps & { children?: ReactNode }) {
  return <BayMap {...p} modes={{ lines }} />;
}
