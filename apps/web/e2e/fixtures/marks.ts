// The network fixture (the production service's /now/network on Thanksgiving 2026, 11:43 AM, test data only), the same
// view moved to the tests' EVENING (`EVENING_NETWORK`: a view days behind the page's clock is set aside, #234), and a
// copy padded to any number of marks for the busy-map checks: extra trains are copies of real ones moved along their
// own line by a few hundred metres, so every one is on a line the page has. `withFerries` adds the ferries of the
// daytime recording the replay plays (services/live/testdata/bay, Friday 2026-11-27, 2:18 PM), with their times
// moved to the fixture's moment: test data only, never served.
import network from "./network.json" with { type: "json" };
import connections from "./connections-millbrae.json" with { type: "json" };
import ferries from "./ferries.json" with { type: "json" };
import type { NetworkVehicle, NetworkView } from "@caltrip/data/live/browser";
import { EVENING } from "../live";

export const NETWORK = network as unknown as NetworkView;
export const CONNECTIONS_MILLBRAE = connections;
export const AS_OF = Date.parse(NETWORK.asOf!);

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
/**
 * A view with every time in it moved by the same amount, so its `asOf` is `at`: the same trains, places and gaps
 * between their times, at another moment. Test data only.
 */
export function movedTo<T>(view: T & { asOf: string | null }, at: Date): T {
  const by = at.getTime() - Date.parse(view.asOf!);
  const move = (v: unknown): unknown =>
    typeof v === "string" && ISO.test(v) ? new Date(Date.parse(v) + by).toISOString()
      : Array.isArray(v) ? v.map(move)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, move(x)]))
      : v;
  return move(view) as T;
}

/**
 * The fixture at the tests' EVENING (Tuesday, Dec 1, 5:57 PM), for tests whose page clock is EVENING with no heartbeat
 * to set it to the fixture's moment: there it is current, as a view the service just sent. Its Caltrain trains are
 * Thanksgiving's Weekend Locals, which the page draws over the evening's timetable as it always has.
 */
export const EVENING_NETWORK = movedTo(NETWORK, EVENING);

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

/** The fixture with ferries reported (the daytime recording's, moved to the fixture's moment). */
export function withFerries(): NetworkView {
  const row = ferries.row as unknown as NetworkView["systems"][number];
  return {
    ...NETWORK,
    systems: NETWORK.systems.map((s) => (s.system === "ferry" ? row : s)),
    vehicles: [...NETWORK.vehicles, ...(ferries.vehicles as unknown as NetworkVehicle[])],
  };
}
