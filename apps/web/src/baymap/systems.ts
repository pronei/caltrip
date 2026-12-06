// Which systems the map draws. A rider's choice is kept on the device (localStorage, never the address), and
// anything odd there (blocked storage, a full one, an old shape, a system that no longer exists) gives the defaults.
import { SYSTEM_DEFAULT_ON, SYSTEMS, type SystemId } from "@caltrip/data/network";

export const STORAGE_KEY = "caltrip.mapSystems";
export type SystemsOn = Record<SystemId, boolean>;

export function defaults(): SystemsOn {
  return { ...SYSTEM_DEFAULT_ON };
}

/** What was saved, over the defaults: a value counts only where it is a boolean for a known system. */
export function load(storage: Pick<Storage, "getItem"> | undefined): SystemsOn {
  const out = defaults();
  let saved: unknown;
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return out;
    saved = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return out;
  for (const id of SYSTEMS) {
    const v = (saved as Record<string, unknown>)[id];
    if (typeof v === "boolean") out[id] = v;
  }
  return out;
}

/** Keeps the choice for the next visit; a private window or a full store just keeps it for this one. */
export function save(storage: Pick<Storage, "setItem"> | undefined, on: SystemsOn): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(on));
  } catch {
    // Storage blocked or full: the switches still work for the visit.
  }
}

/** The one system that is on, or null (none, or several). */
export function solo(on: SystemsOn): SystemId | null {
  const ids = SYSTEMS.filter((id) => on[id]);
  return ids.length === 1 ? ids[0] : null;
}

/** The usual set: the defaults, Caltrain, BART, VTA and Muni on and the rest off. */
export function isUsual(on: SystemsOn): boolean {
  return SYSTEMS.every((id) => on[id] === SYSTEM_DEFAULT_ON[id]);
}

/** The Systems button: its word, the count it carries when the set isn't the usual one, and the name it is heard by. */
export function systemsLabel(on: SystemsOn): { text: string; count: string | null; label: string } {
  if (isUsual(on)) return { text: "Systems", count: null, label: "Systems" };
  const n = SYSTEMS.filter((id) => on[id]).length;
  return n ? { text: "Systems", count: `${n} of ${SYSTEMS.length}`, label: `Systems, ${n} of ${SYSTEMS.length} on the map` } : { text: "Systems", count: "none on", label: "Systems, none on the map" };
}
