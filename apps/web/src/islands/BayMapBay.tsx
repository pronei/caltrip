// The map island's entry for /map/: the core (./BayMap) with the Bay mode, the only mode in this page's first script.
// Import nothing else here. Code for the Bay pane goes in ../baymap/bay.tsx (or a part only it imports); code the
// Area's first paint needs too goes in the core. The Area and Station modes arrive after hydration (../baymap/modes.ts).
import { bay } from "../baymap/bay";
import BayMap, { type BayMapProps } from "./BayMap";

export default function BayMapBay(p: BayMapProps) {
  return <BayMap {...p} modes={{ bay }} />;
}
