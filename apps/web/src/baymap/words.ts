// Trains in words: where a train is and how the map knows, said the same way in the trains list, on each train's
// button on the map, and in the picked train's card.
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { AT_PLATFORM_M, placeWords, type RunEnd } from "../lib/train-place";
import type { Corridor } from "../map/corridor";
import { SERVICE_NAME, type MapVehicle } from "../map/model";
import type { Picked } from "./selection";

/** A train with, where the island has worked it out from the timetable (lib/train-run.ts), the end of its run it is at. */
type Placed = MapVehicle & { runEnd?: RunEnd | null };

/**
 * The ends the line alone shows, without the timetable. A train placed between two stations against the way it runs is
 * one whose next stop is still its first (../baymap/network.ts takes the stop behind it from which side of that stop
 * 511's position is): it is there. A northbound train at San Francisco, or a southbound one at Gilroy, has arrived.
 */
function lineEnd(corridor: Corridor, v: MapVehicle): RunEnd | null {
  const [a, b] = v.between.map((id) => corridor.station(id));
  if (!a || !b) return null;
  const on = (b.measure - a.measure) * (v.direction === "sb" ? 1 : -1);
  if (on < 0) return { end: "origin", station: b.id };
  if (b !== (v.direction === "sb" ? corridor.stations.at(-1) : corridor.stations[0])) return null;
  const reported = v.provenance !== "schedule" && !v.estimated;
  return on === 0 || (reported && on * (1 - v.fraction) <= AT_PLATFORM_M) ? { end: "terminus", station: b.id } : null;
}

/** Where a train is, in lib/train-place.ts's words, which Now's line at a glance says too. */
export function whereIs(corridor: Corridor, v: Placed): string {
  return placeWords(v, (id) => corridor.station(id)?.name ?? id, v.runEnd ?? lineEnd(corridor, v));
}

/** Whole seconds from `asOf` to `now`, never negative; null when `asOf` is missing or doesn't parse. */
function secondsSince(asOf: string | null | undefined, now: number): number | null {
  const at = asOf ? Date.parse(asOf) : NaN;
  return Number.isFinite(at) ? Math.max(0, Math.round((now - at) / 1000)) : null;
}

/** "40 seconds", "9 minutes": how long since `asOf`; null when it doesn't parse. */
export function sinceWords(asOf: string | null | undefined, now: number): string | null {
  const s = secondsSince(asOf, now);
  if (s === null) return null;
  const [n, unit] = s < 60 ? [s, "second"] : [Math.floor(s / 60), "minute"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "just now", "40 seconds ago", "9 minutes ago": how old a report or a system's times are; null when `asOf` doesn't parse. */
export function ageWords(asOf: string | null | undefined, now: number): string | null {
  const s = secondsSince(asOf, now);
  return s === null ? null : s < 5 ? "just now" : `${sinceWords(asOf, now)} ago`;
}

/** "reported 40 seconds ago", "estimated from 511’s stop times", "from the timetable". */
export function howKnown(v: MapVehicle, now: number): string {
  if (v.provenance === "schedule") return "from the timetable";
  if (v.provenance === "illustrative") return "illustrative position";
  if (v.estimated) return "estimated from 511’s stop times";
  const age = ageWords(v.asOf, now);
  return age ? `reported ${age}` : "reported by 511";
}

/** "Southbound Express": a Caltrain train's direction and service, as its cards head it. */
export const caltrainTitle = (v: MapVehicle): string => `${v.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[v.service]}`;

/** Each Caltrain train's history in a sentence, once the file has loaded: the island sets it from the lazy chunk. */
let historySaid: ((train: number) => string | undefined) | null = null;
export const sayHistory = (f: typeof historySaid): void => void (historySaid = f);

/**
 * "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago", and once the history has loaded, how
 * it has run: the train's card is hidden from a screen reader, and this is everything it says.
 */
export function trainSaid(corridor: Corridor, v: MapVehicle, now: number): string {
  const h = historySaid?.(v.train);
  return `${v.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[v.service]} ${v.train}, ${whereIs(corridor, v)}, ${howKnown(v, now)}${h ? `. ${h}` : ""}`;
}

/**
 * How the pane names one of a system's trains, in its card, its glance and its live region. Ferries are plural and run
 * boats; every other system is one name with trains ("BART train", "its train").
 */
type VehicleWords = { name: string; title: string; a: string; this: string; that: string; off: string };
const VEHICLE: Partial<Record<SystemId, VehicleWords>> = {
  ferry: { name: "Ferry", title: "Ferry", a: "a ferry", this: "this boat", that: "That boat", off: "Ferries are off, so the boat is no longer followed." },
};
/**
 * `name` heads a card's title ("BART · …", "Ferry · …"); `title` is the card's title with nothing else known; `that`
 * starts the sentence for one that has left the view ("That boat isn’t on the map right now.").
 */
export function vehicleWords(system: SystemId): VehicleWords {
  const name = SYSTEM_NAME[system];
  return VEHICLE[system] ?? { name, title: `${name} train`, a: `a ${name} train`, this: "this train", that: "That train", off: `${name} is off, so its train is no longer followed.` };
}

/** The system a pick's id names: a Caltrain number, or "<system>:<id>" for a known system; null otherwise. */
export function systemOfPick(id: string): SystemId | null {
  if (/^\d+$/.test(id)) return "caltrain";
  const sys = id.slice(0, id.indexOf(":")) as SystemId;
  return id.includes(":") && sys in SYSTEM_NAME ? sys : null;
}

/**
 * What the pane's live region says when a train is picked ("Following southbound Local 150"; another system's, as its
 * card says it: "Following a BART train", "Following a ferry") or let go ("Stopped following the 150", "Stopped
 * following this train", "Stopped following this boat"). Nothing picked: "".
 */
export function pickSaid(how: "pick" | "stop", picked: Picked): string {
  if (picked.kind === "none") return "";
  if (how === "pick") {
    if (picked.kind === "train") return `Following ${picked.train.direction === "nb" ? "northbound" : "southbound"} ${SERVICE_NAME[picked.train.service]} ${picked.train.train}`;
    if (picked.kind === "other") return `Following ${vehicleWords(picked.vehicle.system).a}`;
  }
  const id = picked.kind === "train" ? String(picked.train.train) : picked.kind === "missing" ? picked.id : null;
  const sys = picked.kind === "other" ? picked.vehicle.system : id ? systemOfPick(id) : null;
  const whom = id && !id.includes(":") ? `the ${id}` : sys ? vehicleWords(sys).this : "this train";
  return `${how === "pick" ? "Following" : "Stopped following"} ${whom}`;
}

// ── Every system's trains (the network view) ────────────────────────────────────────────────────────────────────

/** "BART’s", "511’s": whose stop times or positions. */
export const feedOwner = (feed: string): string => (feed === "bart" ? "BART’s" : `${feed}’s`);
const feedName = (feed: string): string => (feed === "bart" ? "BART" : feed);
const count = (system: SystemId, n: number) => `${n} ${system === "ferry" ? (n === 1 ? "boat" : "boats") : n === 1 ? "train" : "trains"}`;
export const NO_LIVE_DATA = "No live data right now";

/** A system's row: "38 trains · estimated from BART’s stop times", "12 trains · positions from 511", "No live data right now", "38 trains · replayed recording, illustrative". */
export function systemNote(s: NetworkSystemStatus, replay = false): string {
  if (!s.vehicles) return NO_LIVE_DATA;
  const from = replay ? "replayed recording, illustrative"
    : s.positions === "reported" ? `positions from ${feedName(s.feed)}`
    : s.positions === "estimated" ? `estimated from ${feedOwner(s.feed)} stop times`
    : "from the timetable";
  return [count(s.system, s.vehicles), from, s.stale ? "not current" : ""].filter(Boolean).join(" · ");
}

/** "reported 40 seconds ago" | "estimated from BART’s stop times, 20 seconds ago" | "from the timetable" */
export function howKnownNet(v: NetworkVehicle, feed: string, now: number): string {
  const age = ageWords(v.asOf, now);
  let said: string;
  if (v.source === "timetable") said = "from the timetable";
  else if (v.source === "estimated") said = `estimated from ${feedOwner(feed)} stop times${age ? `, ${age}` : ""}`;
  else said = age ? `reported ${age}` : `reported by ${feedName(feed)}`;
  return v.provenance === "illustrative" ? `${said}, replayed (illustrative)` : said;
}

/** "18:02": 24-hour, Pacific, as the kit's TimeDisplay takes it. */
export const HHMM = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Another system's train in parts, for its picked card, its glance and (#205) its hover card. */
export type OtherTrainParts = {
  /** "BART · Green line to Daly City"; "BART train" (a ferry: "Ferry") when the view gives neither line nor destination. */
  title: string;
  /** "between Union City and South Hayward", "at Oakland"; null when the view doesn't say. */
  where: string | null;
  /** "estimated from BART’s stop times, 20 seconds ago" (howKnownNet). */
  how: string;
  /** Its next stop and the time it is due there ("18:41"): about, unless the place is the timetable's. */
  next: { station: string; at: string | null; estimate: boolean } | null;
};

/**
 * Every word from the network view's vehicle and the network file's names; what they don't give is left out. A line
 * is said by its name in the network file; BART names its lines by colour alone, so the canvas says "Green line" (a
 * name that already ends in "line" is said as it is).
 */
export function otherTrainParts(
  v: NetworkVehicle,
  stationName: (id: string) => string | undefined,
  lineOf: ((id: string) => { name: string } | undefined) | undefined,
  feed: string,
  now: number,
): OtherTrainParts {
  const words = vehicleWords(v.system);
  const line = lineOf?.(v.line)?.name;
  const to = v.destination ? ` to ${v.destination}` : "";
  const said = v.system === "bart" && line && !/\bline$/i.test(line) ? `${line} line` : line;
  const title = said ? `${words.name} · ${said}${to}` : to ? `${words.name}${to}` : words.title;
  const [at, prev, next] = [v.standing, v.prev?.station, v.next?.station].map((id) => (id ? stationName(id) : undefined));
  const where = at ? `at ${at}` : prev && next ? `between ${prev} and ${next}` : null;
  const due = v.next ? Date.parse(v.next.at) : NaN;
  return {
    title,
    where,
    how: howKnownNet(v, feed, now),
    next: next ? { station: next, at: Number.isFinite(due) ? HHMM.format(due) : null, estimate: v.source !== "timetable" } : null,
  };
}
