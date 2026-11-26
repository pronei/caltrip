// The network fixture (the production service's /now/network on Thanksgiving 2026, 11:43 AM, test data only) and a
// copy padded to any number of marks for the busy-map checks: extra trains are copies of real ones moved along their
// own line by a few hundred metres, so every one is on a line the page has.
import network from "./network.json" with { type: "json" };
import connections from "./connections-millbrae.json" with { type: "json" };
import type { NetworkVehicle, NetworkView } from "@caltrip/data/live/browser";

export const NETWORK = network as unknown as NetworkView;
export const CONNECTIONS_MILLBRAE = connections;
export const AS_OF = Date.parse(NETWORK.asOf!);

export function withMarks(n: number): NetworkView {
  const base = NETWORK.vehicles.filter((v) => v.system !== "caltrain");
  const vehicles: NetworkVehicle[] = [...NETWORK.vehicles];
  for (let i = 0; vehicles.length < n; i++) {
    const v = base[i % base.length];
    const shift = 300 * (1 + Math.floor(i / base.length));
    const d = v.next && v.next.alongM < v.alongM ? -shift : shift;
    vehicles.push({ ...v, id: `${v.id}-copy${i}`, alongM: Math.max(0, v.alongM - d), prev: undefined });
  }
  return { ...NETWORK, vehicles };
}
