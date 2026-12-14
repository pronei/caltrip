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

/**
 * The usual set: the defaults, Caltrain, BART, VTA and Muni on and the rest off, and (given `off`) every line of them
 * on. The Systems button counts systems only, so it asks without `off`.
 */
export function isUsual(on: SystemsOn, off?: ReadonlySet<string>): boolean {
  return SYSTEMS.every((id) => on[id] === SYSTEM_DEFAULT_ON[id]) && !off?.size;
}

// ── Lines, one by one, in step with their systems (WP32) ───────────────────────────────────────────────────────────

/** The lines switched off, by the network file's line id: a JSON array, so a line the data gains later starts on. */
export const LINES_KEY = "caltrip.mapLines";
export type LineRef = { id: string; system: SystemId };
/** What both pictures draw: the systems on, and the lines of them switched off one by one. */
export type Drawn = { systems: SystemsOn; off: ReadonlySet<string> };
export type Switched = { kind: "system"; id: SystemId; on: boolean } | { kind: "line"; id: string; on: boolean } | { kind: "usual" };

const NONE: ReadonlySet<string> = new Set();

/**
 * The normal form both switches keep: `off` holds only known lines of systems that are on, and never every line of
 * one (a system is never on with nothing drawn; its last line off switches it off, and its entries go with it).
 */
function normal(systems: SystemsOn, off: Iterable<string>, lines: readonly LineRef[]): Drawn {
  const on = { ...systems };
  const kept = new Set<string>();
  const want = new Set(off);
  for (const id of SYSTEMS) {
    const mine = lines.filter((l) => l.system === id);
    const offHere = mine.filter((l) => want.has(l.id));
    if (!on[id] || !offHere.length) continue;
    if (offHere.length === mine.length) on[id] = false;
    else for (const l of offHere) kept.add(l.id);
  }
  return { systems: on, off: kept.size ? kept : NONE };
}

/**
 * The lines switched off, as saved, for the systems as loaded: ids the data no longer has, lines of a system that is
 * off, and a set that would leave an on system with no line are dropped. Blocked, full or odd storage gives every line on.
 */
export function loadLines(storage: Pick<Storage, "getItem"> | undefined, known: readonly LineRef[], systems: SystemsOn): Set<string> {
  let saved: unknown;
  try {
    const raw = storage?.getItem(LINES_KEY);
    if (!raw) return new Set();
    saved = JSON.parse(raw);
  } catch {
    return new Set();
  }
  if (!Array.isArray(saved)) return new Set();
  const ids = new Set(known.map((l) => l.id));
  const off = saved.filter((x): x is string => typeof x === "string" && ids.has(x));
  // A saved set that would switch a whole system off isn't one the switches ever save: that system keeps every line.
  const mine = (id: SystemId) => known.filter((l) => l.system === id);
  const whole = SYSTEMS.filter((id) => mine(id).length && mine(id).every((l) => off.includes(l.id)));
  return new Set(normal(systems, off.filter((id) => !whole.includes(known.find((l) => l.id === id)!.system)), known).off);
}

/** Keeps the lines switched off for the next visit; a private window or a full store just keeps them for this one. */
export function saveLines(storage: Pick<Storage, "setItem"> | undefined, off: ReadonlySet<string>): void {
  try {
    storage?.setItem(LINES_KEY, JSON.stringify([...off]));
  } catch {
    // Storage blocked or full: the switches still work for the visit.
  }
}

/**
 * The one rule every switch goes through, so a system's switch and its lines' never disagree:
 * - a system's switch turns every line of it on (its entries cleared), or the system off;
 * - a line switched off leaves the rest; the system's last line off switches the system off;
 * - a line switched on while its system is off switches the system on with that line alone;
 * - "Show the usual systems" puts the usual four on with every line.
 */
export function switched(was: Drawn, e: Switched, lines: readonly LineRef[]): Drawn {
  if (e.kind === "usual") return { systems: defaults(), off: NONE };
  if (e.kind === "system") {
    const off = [...was.off].filter((id) => lines.find((l) => l.id === id)?.system !== e.id);
    return normal({ ...was.systems, [e.id]: e.on }, off, lines);
  }
  const line = lines.find((l) => l.id === e.id);
  if (!line) return was;
  if (e.on) {
    if (was.systems[line.system]) return normal(was.systems, [...was.off].filter((id) => id !== e.id), lines);
    const others = lines.filter((l) => l.system === line.system && l.id !== e.id).map((l) => l.id);
    return normal({ ...was.systems, [line.system]: true }, [...was.off, ...others], lines);
  }
  // Off: a line of a system that is off is already not drawn.
  if (!was.systems[line.system]) return was;
  return normal(was.systems, [...was.off, e.id], lines);
}

/** Every line drawn: each line of a system that is on, but those switched off. What both pictures take as `drawn`. */
export function drawnLines(d: Drawn, lines: readonly LineRef[]): Set<string> {
  return new Set(lines.filter((l) => d.systems[l.system] && !d.off.has(l.id)).map((l) => l.id));
}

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
