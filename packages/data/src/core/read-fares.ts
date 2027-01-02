/**
 * Reads a feed's fare tables into a policy. What it can't read is `none`, never a guess. Build time only: it must not be
 * imported from `query.ts`, `origin.ts`, `src/index.ts`, `network/index.ts` or anything under `apps/web/src`.
 */
import { parseCsv, type GtfsFiles } from "../gtfs/tables.ts";
import type { FarePolicy } from "./types.ts";

/** The feed's GTFS fares v1 as a policy, keyed by its own zone ids. Fares v2 isn't read. */
export function readFarePolicy(files: GtfsFiles): FarePolicy {
  const fares = parseCsv(files["fare_attributes.txt"] ?? "").map((f) => ({ id: f.fare_id!, currency: f.currency_type, price: f.price ? Number(f.price) : NaN }));
  if (fares.some((f) => f.currency !== "USD" || !Number.isFinite(f.price))) return { kind: "none" };

  const rules = parseCsv(files["fare_rules.txt"] ?? "");
  const zoned = rules.filter((r) => r.origin_id && r.destination_id);
  if (fares.length && zoned.length) {
    // A zone id may hold a hyphen, so two pairs can share a key ("A-B" to "C", "A" to "B-C"): one's price would be the other's.
    const originOf = new Map<string, string>();
    for (const r of zoned) {
      const key = `${r.origin_id}-${r.destination_id}`;
      if ((originOf.get(key) ?? r.origin_id) !== r.origin_id) return { kind: "none" };
      originOf.set(key, r.origin_id!);
    }
    const adult: Record<string, number> = {};
    for (const f of fares) {
      for (const r of zoned) if (r.fare_id === f.id) adult[`${r.origin_id}-${r.destination_id}`] = f.price;
    }
    return Object.keys(adult).length ? { kind: "zones", adult } : { kind: "none" };
  }
  if (!rules.length && fares.length === 1) return { kind: "flat", adult: fares[0]!.price };
  return { kind: "none" };
}
