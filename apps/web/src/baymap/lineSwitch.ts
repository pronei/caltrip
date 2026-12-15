// Lines, one by one, in step with their systems (WP32): the rule both kinds of switch go through, and the lines kept
// on the device. The island loads this with import() once it has hydrated (islands/BayMap.tsx), as the pane loads
// the chips that press it (./pane/LineChips.tsx), so neither is in any map page's first script. It imports no value:
// one the first script has too would be cut into a chunk of its own there. Until it comes no line is off and there is
// no chip, so a system's switch is the plain change, and "Show the usual systems" is always the defaults with every
// line (BayMap › onSwitch and onUsual say both).
import type { SystemId } from "@caltrip/data/network";
import type { SystemsOn } from "./systems";

/** The lines switched off, by the network file's line id: a JSON array, so a line the data gains later starts on. */
export const LINES_KEY = "caltrip.mapLines";
/** Every system's lines, in key order, by id: the page's `systemLines` (server.ts) as it comes. */
export type LinesBySystem = Partial<Record<SystemId, readonly { id: string }[]>>;
/** What both pictures draw: the systems on, and the lines of them switched off one by one. */
export type Drawn = { systems: SystemsOn; off: ReadonlySet<string> };
/**
 * A switch pressed: a system's (its id, "bart") or a line's (the network file's line id, "bart:green"). A line's id is
 * never a system's, so the rule tells them apart by whether `systems` has it.
 */
export type Switched = { id: string; on: boolean };

const NONE: ReadonlySet<string> = new Set();
/** A system's line ids, in key order. */
const linesOf = (lines: LinesBySystem, system: SystemId) => (lines[system] ?? []).map((l) => l.id);
const systemsOf = (lines: LinesBySystem) => Object.keys(lines) as SystemId[];

/**
 * The lines switched off, as saved, for the systems as loaded. Both switches keep one normal form, and this keeps it
 * too: `off` holds only known lines of systems that are on, and never every line of one. So ids the data no longer
 * has and lines of a system that is off are dropped, and a set that would leave an on system with no line (the
 * switches never save one) gives that system every line. Blocked, full or odd storage gives every line on.
 * The lines were saved for the systems as `loaded`; `now`, the systems as they are when this module comes. One that
 * differs was switched meanwhile (a system's switch, or "Show the usual systems"), and under the rule that press would
 * have turned every line of it on, so its saved lines are dropped, here and on the device.
 */
export function loadLines(storage: Pick<Storage, "getItem" | "setItem"> | undefined, known: LinesBySystem, loaded: SystemsOn, now: SystemsOn = loaded): Set<string> {
  let saved: unknown;
  try {
    saved = JSON.parse(storage?.getItem(LINES_KEY) || "0");
  } catch {
    // Blocked storage or not JSON: every line on.
  }
  const off = new Set<string>();
  let pressed = false;
  if (Array.isArray(saved)) {
    for (const id of systemsOf(known)) {
      const mine = linesOf(known, id);
      const here = mine.filter((l) => saved.includes(l));
      const kept = loaded[id] === now[id];
      pressed ||= !kept;
      if (now[id] && kept && here.length < mine.length) for (const l of here) off.add(l);
    }
  }
  if (pressed) saveLines(storage, off);
  return off;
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
 * - "Show the usual systems" puts the usual four on with every line (said in BayMap › onUsual: no line is left off).
 * Only the system pressed changes, so the result keeps the normal form loadLines describes; with no system changed
 * its `systems` is the one it was given (the island frames the Bay again only when the systems change).
 */
export function switched(was: Drawn, e: Switched, lines: LinesBySystem): Drawn {
  const own = e.id in was.systems;
  const system = own ? (e.id as SystemId) : systemsOf(lines).find((s) => linesOf(lines, s).includes(e.id));
  if (!system) return was;
  const mine = linesOf(lines, system);
  // The system's lines off once the press is done: none for its own switch; for a line's, the line itself changes,
  // and a system that was off had every line off.
  const mineOff = own ? [] : mine.filter((l) => (l === e.id ? !e.on : !was.systems[system] || was.off.has(l)));
  const on = own ? e.on : mineOff.length < mine.length;
  const off = new Set([...was.off].filter((l) => !mine.includes(l)));
  if (on) for (const l of mineOff) off.add(l);
  return { systems: was.systems[system] === on ? was.systems : { ...was.systems, [system]: on }, off: off.size ? off : NONE };
}

/** Every line drawn: each line of a system that is on, but those switched off. What both pictures take as `drawn`. */
export function drawnLines(d: Drawn, lines: LinesBySystem): Set<string> {
  return new Set(systemsOf(lines).flatMap((s) => (d.systems[s] ? linesOf(lines, s).filter((l) => !d.off.has(l)) : [])));
}
