// Which systems the map draws. A rider's choice is kept on the device (localStorage, never the address), and
// anything odd there (blocked storage, a full one, an old shape, a system that no longer exists) gives the defaults.
import { SYSTEM_DEFAULT_ON, SYSTEMS, type BaySystemId, type SystemId } from "@caltrip/data/network";

export const STORAGE_KEY = "caltrip.mapSystems";
/** The Bay's six, always; another region's system only where its own map sets it. */
export type SystemsOn = Record<BaySystemId, boolean> & Partial<Record<SystemId, boolean>>;

export function defaults(): SystemsOn {
  return Object.fromEntries(SYSTEMS.map((id) => [id, SYSTEM_DEFAULT_ON[id]])) as SystemsOn;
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

/**
 * The usual set: the defaults, Caltrain, BART, VTA and Muni on and the rest off, and (given `off`) every line of them
 * on. The Systems button counts systems only, so it asks without `off`.
 */
export function isUsual(on: SystemsOn, off?: ReadonlySet<string>): boolean {
  return SYSTEMS.every((id) => on[id] === SYSTEM_DEFAULT_ON[id]) && !off?.size;
}

// The lines switched off one by one, and the rule that keeps them in step with these switches, are in ./lineSwitch.ts,
// loaded after hydration (WP32).

/**
 * The systems a switch has just turned on that offer "Show it" on their card: on now and not before, with lines this
 * week (not `empty`), none of them in view, and somewhere to show: a system with no extent points inside the ring of
 * the Bay has nothing "Show it" could fit, so it gets no button that does nothing (#239).
 */
export function newlyOffScreen(next: SystemsOn, was: SystemsOn, o: { empty: readonly SystemId[]; extents: Partial<Record<SystemId, readonly unknown[]>>; onScreen: (id: SystemId) => boolean }): SystemId[] {
  return SYSTEMS.filter((id) => next[id] && !was[id] && !o.empty.includes(id) && Boolean(o.extents[id]?.length) && !o.onScreen(id));
}

/** The Systems button: its word, the count it carries when the set isn't the usual one, and the name it is heard by. */
export function systemsLabel(on: SystemsOn): { text: string; count: string | null; label: string } {
  if (isUsual(on)) return { text: "Systems", count: null, label: "Systems" };
  const n = SYSTEMS.filter((id) => on[id]).length;
  return n ? { text: "Systems", count: `${n} of ${SYSTEMS.length}`, label: `Systems, ${n} of ${SYSTEMS.length} on the map` } : { text: "Systems", count: "none on", label: "Systems, none on the map" };
}
