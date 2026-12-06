// The map island's entry for /map/<station>/: the core (./BayMap) with the Area mode, the only mode in this page's
// first script. Import nothing else here. Code for the Area pane goes in ../baymap/area.tsx (or a part only it
// imports, like ../baymap/ConnectionsLive.tsx); code the Bay's first paint needs too goes in the core. The Bay and
// Station modes arrive after hydration (../baymap/modes.ts).
import { area } from "../baymap/area";
import BayMap, { type BayMapProps } from "./BayMap";

export default function BayMapArea(p: BayMapProps) {
  return <BayMap {...p} modes={{ area }} />;
}
