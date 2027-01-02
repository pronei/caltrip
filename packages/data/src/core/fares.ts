/**
 * What a ride costs under a system's fare policy, whatever the agency. A fare is never guessed: what a policy doesn't
 * price is undefined. This is the one fares module that may reach an island, so it imports nothing at runtime; reading
 * a policy from a feed is `read-fares.ts`.
 */
import type { CoreFare, FarePolicy } from "./types.ts";

/** One end of a ride: a stop's id and, where the system charges by zone, its zone. */
export interface FareEnd {
  id: string;
  fareZone?: string;
}

/** The fare from one end to the other: the adult fare, or with `rider` that rider category's. */
export function fareBetween(policy: FarePolicy, from: FareEnd, to: FareEnd, rider?: string): CoreFare | undefined {
  if (policy.kind === "none") return undefined;
  const table = rider === undefined ? policy.adult : policy.reduced?.[rider];
  let amount: number | undefined;
  if (typeof table === "number") amount = table;
  else if (policy.kind === "pairs") amount = table?.[`${from.id}-${to.id}`];
  else if (from.fareZone !== undefined && to.fareZone !== undefined) amount = table?.[`${from.fareZone}-${to.fareZone}`];
  return amount === undefined ? undefined : { amount, currency: "USD", provenance: "schedule" };
}
