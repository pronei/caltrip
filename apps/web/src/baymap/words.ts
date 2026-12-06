// Trains in words: where a train is and how the map knows, said the same way in the trains list, on each train's
// button on the map, and in the picked train's card.
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import type { Corridor } from "../map/corridor";
import { SERVICE_NAME, type MapVehicle } from "../map/model";
import type { Picked } from "./selection";

/** "at Millbrae", "between Hillsdale and Belmont", "approaching Palo Alto" (more than 85% of the way there). */
export function whereIs(corridor: Corridor, v: MapVehicle): string {
  const name = (id: string) => corridor.station(id)?.name ?? id;
  const [a, b] = v.between;
  // `between: [a, a]` is the service's way of saying the train is at a stop (its first or last, or standing).
  if (a === b) return `at ${name(a)}`;
  if (v.fraction > 0.85) return `approaching ${name(b)}`;
  return `between ${name(a)} and ${name(b)}`;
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

/** "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago" */
export function trainSaid(corridor: Corridor, v: MapVehicle, now: number): string {
  return `${v.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[v.service]} ${v.train}, ${whereIs(corridor, v)}, ${howKnown(v, now)}`;
}

/**
 * How the pane names one of a system's trains, in its card, its glance and its live region. Ferries are plural and run
 * boats; every other system is one name with trains ("BART train", "its train").
 */
const VEHICLE: Partial<Record<SystemId, { title: string; a: string; this: string; off: string }>> = {
  ferry: { title: "Ferry", a: "a ferry", this: "this boat", off: "Ferries are off, so the boat is no longer followed." },
};
export function vehicleWords(system: SystemId): { title: string; a: string; this: string; off: string } {
  const name = SYSTEM_NAME[system];
  return VEHICLE[system] ?? { title: `${name} train`, a: `a ${name} train`, this: "this train", off: `${name} is off, so its train is no longer followed.` };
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

/** "reported 40 seconds ago" | "estimated from BART’s stop times" | "estimated from 511’s stop times" | "from the timetable" */
export function howKnownNet(v: NetworkVehicle, feed: string, now: number): string {
  let said: string;
  if (v.source === "timetable") said = "from the timetable";
  else if (v.source === "estimated") said = `estimated from ${feedOwner(feed)} stop times`;
  else {
    const age = ageWords(v.asOf, now);
    said = age ? `reported ${age}` : `reported by ${feedName(feed)}`;
  }
  return v.provenance === "illustrative" ? `${said}, replayed (illustrative)` : said;
}

const clock = (iso: string): string | null => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }) : null;
};

/** One line for another system's picked train: "BART to Antioch · next stop Millbrae, expected 6:41 PM · estimated from BART’s stop times". What the feed doesn't give is left out. */
export function otherTrainSaid(v: NetworkVehicle, stationName: (id: string) => string | undefined, feed: string, now: number): string {
  const what = v.destination ? `${SYSTEM_NAME[v.system]} to ${v.destination}` : SYSTEM_NAME[v.system];
  const standing = v.standing ? stationName(v.standing) : undefined;
  const nextName = v.next ? stationName(v.next.station) : undefined;
  const at = v.next ? clock(v.next.at) : null;
  // The time is 511's or BART's prediction, or the timetable's for a train placed from it: say which.
  const when = at ? `, ${v.source === "timetable" ? "scheduled" : "expected"} ${at}` : "";
  const where = standing ? `at ${standing}` : nextName ? `next stop ${nextName}${when}` : "";
  return [what, where, howKnownNet(v, feed, now)].filter(Boolean).join(" · ");
}
