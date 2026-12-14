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

/** The same address with ?train set, or removed: path, query and hash, for history.replaceState. A train picked lets a station go. */
export function withPick(url: URL, id: string | null): string {
  const u = new URL(url.href);
  if (id) u.searchParams.set("train", id);
  else u.searchParams.delete("train");
  if (id) u.searchParams.delete("stop");
  return `${u.pathname}${u.search}${u.hash}`;
}

/** A station's id in the network file: a Caltrain station's is its own ("palo-alto"), another system's "<system>:<id>". */
const STOP = /^[a-z]{3,8}:[\w.:\-]{1,80}$/;

/**
 * The station picked on Lines (WP31, WP25's grammar): `?stop=<system>:<id>`, so `caltrain:palo-alto` or `bart:901109`.
 * Gives the network file's id ("palo-alto", "bart:901109"); anything else is null.
 */
export function readStop(search: string): string | null {
  const v = new URLSearchParams(search).get("stop");
  if (!v || !STOP.test(v)) return null;
  return v.startsWith("caltrain:") ? v.slice(9) : v;
}

/** The same address with ?stop set (a Caltrain station's id prefixed "caltrain:"), or removed. A station picked lets a train go. */
export function withStop(url: URL, id: string | null): string {
  const u = new URL(url.href);
  if (id) {
    u.searchParams.set("stop", id.includes(":") ? id : `caltrain:${id}`);
    u.searchParams.delete("train");
  } else u.searchParams.delete("stop");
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
