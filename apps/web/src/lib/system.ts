/**
 * A region's transit systems as pages: each one's address, its facts in words, and the key the Bay's last one chosen is
 * kept under on the device (components/SystemStore.astro). Safe in islands: names and order come from the network's
 * types, never from its data file.
 */
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import type { SiteRegion } from "./region";

/** localStorage: the last system whose page was opened. */
export const SYSTEM_KEY = "caltrip.system";

export const isSystem = (v: unknown): v is SystemId => (SYSTEMS as readonly unknown[]).includes(v);

/** The system a region's home is about: its main railway, else its first. */
export const homeSystem = ({ main, systems }: Pick<SiteRegion, "main" | "systems">): SystemId => main ?? systems[0]!;

/**
 * The address of `id`'s page, for a link drawn on `on`'s page in the same region. Its home system's is the
 * region's own address. At the root that address, bare, sends a rider on to the system they chose last; so
 * from another system's page its link says whose it is, which stores it.
 */
export function systemHref(region: Pick<SiteRegion, "prefix" | "main" | "systems">, id: SystemId, on: SystemId | null): string {
  const { prefix } = region, home = homeSystem(region);
  if (id !== home) return `${prefix}/systems/${id}/`;
  return prefix || on === home ? `${prefix}/` : `/?system=${home}`;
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

/** "Los Angeles", "Los Angeles and San Diego", "A, B and C". */
export const listWords = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** A count in a sentence: a word up to twelve, a figure after that. */
export const inWords = (n: number): string => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] ?? String(n);

/** "Los Angeles and San Diego come next." */
export const comeNext = (names: readonly string[]): string => (names.length ? `${listWords(names)} ${names.length > 1 ? "come" : "comes"} next.` : "");
