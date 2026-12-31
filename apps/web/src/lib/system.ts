/**
 * The six transit systems as pages: each one's address, its facts in words, the region they are in, and the key the
 * last one chosen is kept under on the device (components/SystemStore.astro). Safe in islands: names and order come
 * from the network's types, never from its data file.
 */
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";

/** localStorage: the last system whose page was opened. */
export const SYSTEM_KEY = "caltrip.system";

/** The one region Caltrip covers: named on the page, not chosen. */
export const REGION = { name: "Bay Area", next: "Los Angeles and San Diego come next." };

export const isSystem = (v: unknown): v is SystemId => (SYSTEMS as readonly unknown[]).includes(v);

/**
 * The address of `id`'s page, for a link drawn on `on`'s page. Caltrain's is the root, which sends a rider on to the
 * system they chose last; so from another system's page its link says Caltrain, which stores it.
 */
export function systemHref(id: SystemId, on: SystemId): string {
  if (id !== "caltrain") return `/systems/${id}/`;
  return on === "caltrain" ? "/" : "/?system=caltrain";
}

/** What a system calls its lines and its stations, one of each; the rest say line and station. */
const NOUNS: Partial<Record<SystemId, [line: string, station: string]>> = { muni: ["line", "stop"], ferry: ["route", "terminal"] };

/** "6 lines · 50 stations", "12 routes · 15 terminals"; Caltrain's says what only it has here. */
export function systemFacts(id: SystemId, n: { lines: number; stations: number }): string {
  const count = (k: number, noun: string) => `${k} ${noun}${k === 1 ? "" : "s"}`;
  const [line, station] = NOUNS[id] ?? ["line", "station"];
  if (id === "caltrain") return `${count(n.stations, station)} · saved trips, fares, live times`;
  return `${count(n.lines, line)} · ${count(n.stations, station)}`;
}

/** A system inside a sentence: "for BART", "for ferries", "for regional rail". */
export const systemInWords = (id: SystemId): string => (id === "ferry" || id === "rail" ? SYSTEM_NAME[id].toLowerCase() : SYSTEM_NAME[id]);

/** What a system's list of lines is called: "BART lines", "Ferry routes". */
export const systemLinesLabel = (id: SystemId): string => (id === "ferry" ? "Ferry routes" : `${SYSTEM_NAME[id]} lines`);
