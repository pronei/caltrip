// The picked train lives in the address (?train=522), so it survives a reload and can be shared; it is never stored.
// Anything in ?train that isn't a Caltrain number or a "<system>:<id>" is ignored.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { MapVehicle } from "../map/model";

const CALTRAIN = /^\d{1,4}$/;
const OTHER = /^[a-z]{3,8}:[\w.:\-]{1,64}$/;

/**
 * The picked train from the address: a Caltrain number, or (from M4) "<system>:<id>", whose id may carry 511's agency
 * ("vta:SC:4043092"). Anything else is null.
 */
export function readPick(search: string): string | null {
  const v = new URLSearchParams(search).get("train");
  return v && (CALTRAIN.test(v) || OTHER.test(v)) ? v : null;
}

/** The same address with ?train set, or removed: path, query and hash, for history.replaceState. */
export function withPick(url: URL, id: string | null): string {
  const u = new URL(url.href);
  if (id) u.searchParams.set("train", id);
  else u.searchParams.delete("train");
  return `${u.pathname}${u.search}${u.hash}`;
}

export type Picked =
  | { kind: "none" }
  | { kind: "train"; train: MapVehicle; net?: NetworkVehicle }
  | { kind: "other"; vehicle: NetworkVehicle }
  | { kind: "missing"; id: string };

/** The pick against the trains running now: a Caltrain train (with its network entry, if any), another system's train, or missing; never a crash. */
export function resolvePick(id: string | null, trains: MapVehicle[], net?: NetworkVehicle[]): Picked {
  if (!id) return { kind: "none" };
  if (CALTRAIN.test(id)) {
    const train = trains.find((t) => String(t.train) === id);
    if (!train) return { kind: "missing", id };
    const n = net?.find((v) => v.id === id);
    return n ? { kind: "train", train, net: n } : { kind: "train", train };
  }
  const vehicle = net?.find((v) => v.id === id);
  return vehicle ? { kind: "other", vehicle } : { kind: "missing", id };
}

/**
 * The Caltrain station a pick is about, for the Area and Station shortcuts: a Caltrain train's next one, or the one it
 * is at (`between` holds it twice). None for another system's train, whose next stop has no Area.
 */
export const stationOfPick = (p: Picked): string | undefined => (p.kind === "train" ? (p.train.runEnd?.station ?? p.train.between[1]) : undefined);
