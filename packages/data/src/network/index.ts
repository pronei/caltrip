export * from "./types.ts";
import type { Network, NetworkLine, SystemId } from "./types.ts";

export function lineById(network: Network, id: string): NetworkLine | undefined {
  for (const s of network.systems) for (const l of s.lines) if (l.id === id) return l;
  return undefined;
}

/** The systems a Caltrain station connects to, in `SYSTEMS` order; `[]` when none. */
export function interchangesOf(network: Network, caltrainStationId: string): SystemId[] {
  return network.interchanges[caltrainStationId] ?? [];
}
