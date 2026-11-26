// The picked train lives in the address (?train=522), so it survives a reload and can be shared; it is never stored.
// Anything in ?train that isn't a Caltrain number or a "<system>:<id>" is ignored.
import type { MapVehicle } from "../map/model";

const CALTRAIN = /^\d{1,4}$/;
const OTHER = /^[a-z]{3,8}:[\w.\-]{1,64}$/;

/** The picked train from the address: a Caltrain number, or (from M4) "<system>:<id>". Anything else is null. */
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

export type Picked = { kind: "none" } | { kind: "train"; train: MapVehicle } | { kind: "missing"; id: string };

/** The pick against the trains running now: found, or missing (not on the line right now), never a crash. */
export function resolvePick(id: string | null, trains: MapVehicle[]): Picked {
  if (!id) return { kind: "none" };
  const train = CALTRAIN.test(id) ? trains.find((t) => String(t.train) === id) : undefined;
  return train ? { kind: "train", train } : { kind: "missing", id };
}
