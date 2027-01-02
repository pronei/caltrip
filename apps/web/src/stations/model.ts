/** What narrows Stations' list and what is left: pure, in the island. The list itself is built by lib/stationsList.ts. */
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { fold } from "@caltrip/data/places/match";
import type { ListStation, StationsList } from "../lib/stationsList";

/** The text, the one system chosen (or all), and the lines switched off, by id. */
export type Filter = { q: string; system: SystemId | "all"; off: ReadonlySet<string> };
/** `station` indexes the list's stations. A station on three lines is three rows, each with its own key. */
export type Row = { key: string; station: number };
/** One line of a system. `line` indexes the list's lines; null is the system's last group, the stops on no line's list. */
export type Group = { key: string; system: SystemId; line: number | null; title: string; note: string; rows: Row[] };
/** A system's groups, in order. `solo`: its one line, which hangs straight under the system's name. */
export type Section = { key: string; system: SystemId; note: string; stations: number; solo: boolean; groups: Group[] };

/** What a system calls one of its stations, as its page on Now does (lib/system.ts › systemFacts). */
export const NOUN: Record<SystemId, string> = { caltrain: "station", bart: "station", vta: "station", muni: "stop", ferry: "terminal", rail: "station", sacrt: "station" };

type Folded = { text: string; /** Where each folded letter starts and ends in the name as written. */ at: [number, number][] };
const folded = new Map<string, Folded>();
/** `fold`, keeping where each letter came from: accents and apostrophes vanish, other marks are one space. */
function foldedName(name: string): Folded {
  const kept = folded.get(name);
  if (kept) return kept;
  const out: Folded = { text: "", at: [] };
  let i = 0;
  for (const c of name) {
    const end = i + c.length, f = fold(c);
    if (f) for (const x of f) (out.text += x), out.at.push([i, end]);
    else if (/[\u0300-\u036f]/.test(c)) out.at.length && (out.at.at(-1)![1] = end);
    else if (!/['’`]/.test(c) && out.text && !out.text.endsWith(" ")) (out.text += " "), out.at.push([i, end]);
    i = end;
  }
  folded.set(name, out);
  return out;
}

/**
 * The name cut around the first match of `q`, on the letters as written; null where it doesn't match or nothing was
 * typed. Text with a mark in it ("& k") matches the name as written first; then case, accents and marks are folded.
 */
export function hit(name: string, q: string): [before: string, match: string, after: string] | null {
  const typed = q.trim();
  if (!typed) return null;
  const cut = (from: number, to: number): [string, string, string] => [name.slice(0, from), name.slice(from, to), name.slice(to)];
  const lower = name.toLowerCase();
  const plain = lower.length === name.length ? lower.indexOf(typed.toLowerCase()) : -1;
  // A letter right before an accent written apart is not a match of the bare letter's end: the folded way takes both.
  if (plain >= 0 && !/^[\u0300-\u036f]/.test(name.slice(plain + typed.length))) return cut(plain, plain + typed.length);
  const needle = fold(typed);
  if (!needle) return null;
  const { text, at } = foldedName(name);
  const i = text.indexOf(needle);
  return i < 0 ? null : cut(at[i]![0], at[i + needle.length - 1]![1]);
}

/**
 * `hit` on a station's name; failing that, with the words a rider may put beside it left out: its system's name and
 * "station" ("millbrae bart", "diridon station"). Those words alone find nothing.
 */
export function match(station: Pick<ListStation, "name" | "system">, q: string): ReturnType<typeof hit> {
  const found = hit(station.name, q);
  if (found) return found;
  const words = fold(q).split(" "), beside = new Set(["station", NOUN[station.system], ...fold(SYSTEM_NAME[station.system]).split(" ")]);
  const rest = words.filter((w) => !beside.has(w));
  return rest.length && rest.length < words.length ? hit(station.name, rest.join(" ")) : null;
}

/**
 * Why a stop is on no line's list: a list is one trip's stops, one way (docs/data/network.md › Lines). In the feed of
 * 2027-01-02 eleven of Muni's twelve are the return trip's alone, and one (Ulloa & Lenox) is some short runs'.
 */
const LOOSE_NOTE = "Each line lists its stops one way. These are served only on the way back, or by some trips.";

/** The groups a filter leaves, system by system: each line that is on with the rows that match, then the stops on no line's list. */
export function groupsOf(list: StationsList, f: Filter): Group[] {
  const all = !f.q.trim();
  const shows = list.stations.map((s) => (f.system === "all" || s.system === f.system) && (all || match(s, f.q) !== null));
  const onLine = new Set(list.lines.flatMap((l) => l.stops));
  return list.systems.flatMap((system) => {
    const groups = linesOf(list, system).flatMap((line): Group[] => {
      const l = list.lines[line]!;
      const rows = f.off.has(l.id) ? [] : l.stops.filter((i) => shows[i]).map((station) => ({ key: `${l.id}|${list.stations[station]!.id}`, station }));
      return rows.length ? [{ key: `g|${l.id}`, system, line, title: l.label, note: l.ends, rows }] : [];
    });
    const loose = list.stations.flatMap((s, station) => (s.system === system && shows[station] && !onLine.has(station) ? [{ key: `loose|${s.id}`, station }] : []));
    return loose.length ? [...groups, { key: `g|loose|${system}`, system, line: null, title: `Other ${NOUN[system]}s`, note: LOOSE_NOTE, rows: loose }] : groups;
  });
}

/** The groups under their systems, each station counted once. The note is the one line's ends, or how many lines are listed. */
export function sectionsOf(list: StationsList, groups: Group[]): Section[] {
  return list.systems.flatMap((system): Section[] => {
    const mine = groups.filter((g) => g.system === system);
    if (!mine.length) return [];
    const total = linesOf(list, system).length, listed = mine.filter((g) => g.line !== null).length;
    const solo = total === 1 && mine.length === 1 && listed === 1;
    const noun = `${system === "ferry" ? "route" : "line"}${total === 1 ? "" : "s"}`;
    return [{ key: `s|${system}`, system, solo, note: solo ? mine[0]!.note : listed === total ? `${total} ${noun}` : `${listed} of ${total} ${noun}`, stations: new Set(mine.flatMap((g) => g.rows.map((r) => r.station))).size, groups: mine }];
  });
}

/** How many stations the groups show, each once, and the words for it: "298 in all", or "of 298" after the figure. */
export function tally(list: StationsList, groups: Group[]): { shown: number; total: number; words: string } {
  const shown = new Set(groups.flatMap((g) => g.rows.map((r) => r.station))).size, total = list.stations.length;
  return { shown, total, words: shown === total ? `${total} in all` : `of ${total}` };
}

/** A system's lines, as indexes, in the list's order. */
export function linesOf(list: StationsList, system: SystemId): number[] {
  return list.lines.flatMap((l, i) => (l.system === system ? [i] : []));
}

/**
 * The station Enter opens: the only one left, or the first of several at one place (Millbrae is Caltrain's and BART's:
 * one name, and a rider changes between them). Two cities' Civic Centers are two places, so Enter
 * opens neither. Each must list the other's system: one alone may mean another station of it nearby (Great America).
 */
export function onlyMatch(list: StationsList, groups: Group[]): ListStation | undefined {
  const left = groups.flatMap((g) => g.rows.map((r) => list.stations[r.station]!));
  const [first] = left;
  return left.every((s) => s.id === first!.id || (s.name === first!.name && s.change.includes(first!.system) && first!.change.includes(s.system))) ? first : undefined;
}
