// The map island's entry for /map/<station>/platforms: the core (./BayMap) with the Station mode, the only mode in this
// page's first script. Import nothing else here. Code for the platforms view goes in ../baymap/station.tsx (or a part
// only it imports, like ../baymap/platform.ts). The Bay and Area modes arrive after hydration (../baymap/modes.ts).
import { station } from "../baymap/station";
import BayMap, { type BayMapProps } from "./BayMap";

export default function BayMapStation(p: BayMapProps) {
  return <BayMap {...p} modes={{ station }} />;
}
