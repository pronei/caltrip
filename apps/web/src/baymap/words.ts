// Trains in words: where a train is and how the map knows, said the same way in the trains list, on each train's
// button on the map, and in the picked train's card.
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { reportInterval } from "../lib/positions";
import type { Corridor } from "../map/corridor";
import { SERVICE_NAME, type MapVehicle } from "../map/model";

/** "at Millbrae", "between Hillsdale and Belmont", "approaching Palo Alto" (more than 85% of the way there). */
export function whereIs(corridor: Corridor, v: MapVehicle): string {
  const name = (id: string) => corridor.station(id)?.name ?? id;
  const [a, b] = v.between;
  // `between: [a, a]` is the service's way of saying the train is at a stop (its first or last, or standing).
  if (a === b) return `at ${name(a)}`;
  if (v.fraction > 0.85) return `approaching ${name(b)}`;
  return `between ${name(a)} and ${name(b)}`;
}

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

/** "reported 40 seconds ago", "estimated from 511's stop times", "from the timetable". */
export function howKnown(v: MapVehicle, now: number): string {
  if (v.provenance === "schedule") return "from the timetable";
  if (v.provenance === "illustrative") return "illustrative position";
  if (v.estimated) return "estimated from 511's stop times";
  const at = Date.parse(v.asOf);
  if (!Number.isFinite(at)) return "reported by 511";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "reported just now";
  return s < 60 ? `reported ${ago(s, "second")}` : `reported ${ago(Math.floor(s / 60), "minute")}`;
}

/** "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago" */
export function trainSaid(corridor: Corridor, v: MapVehicle, now: number): string {
  return `${v.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[v.service]} ${v.train}, ${whereIs(corridor, v)}, ${howKnown(v, now)}`;
}

// ── Every system's trains (the network view) ────────────────────────────────────────────────────────────────────

/** "BART's", "511's": whose stop times or positions. */
export const feedOwner = (feed: string): string => (feed === "bart" ? "BART's" : `${feed}'s`);
const feedName = (feed: string): string => (feed === "bart" ? "BART" : feed);
const count = (system: SystemId, n: number) => `${n} ${system === "ferry" ? (n === 1 ? "boat" : "boats") : n === 1 ? "train" : "trains"}`;
export const NO_LIVE_DATA = "No live data right now";

/** A system's row: "38 trains · estimated from BART's stop times", "12 trains · positions from 511", "No live data right now", "38 trains · replayed recording, illustrative". */
export function systemNote(s: NetworkSystemStatus, replay = false): string {
  if (!s.vehicles) return NO_LIVE_DATA;
  const from = replay ? "replayed recording, illustrative"
    : s.positions === "reported" ? `positions from ${feedName(s.feed)}`
    : s.positions === "estimated" ? `estimated from ${feedOwner(s.feed)} stop times`
    : "from the timetable";
  return [count(s.system, s.vehicles), from, s.stale ? "not current" : ""].filter(Boolean).join(" · ");
}

// ── Each system's card ──────────────────────────────────────────────────────────────────────────────────────────

const OFF: Partial<Record<SystemId, string>> = { ferry: "Off · San Francisco Bay Ferry, Golden Gate Ferry", rail: "Off · ACE, Capitol Corridor" };
const QUIET: Partial<Record<SystemId, string>> = { ferry: "On · no boats running right now", rail: "On · no trains running right now" };

/** A card's second line. */
export function cardNote(id: SystemId, o: { on: boolean; missing: boolean; status?: NetworkSystemStatus; replay?: boolean; format?: (iso: string) => string }): string {
  if (o.missing) return "Not in this week's data";
  if (!o.on) return OFF[id] ?? "Off";
  const s = o.status;
  const note = s ? systemNote(s, o.replay) : NO_LIVE_DATA;
  // The row's own rule says when there is no live data; a fresh feed with nothing on it is a quiet system instead.
  const fresh = s && !s.stale && s.asOf !== null && s.positions !== "none";
  return note === NO_LIVE_DATA && fresh ? (QUIET[id] ?? "On · nothing running right now") : note;
}

/** A card's last line: how often the system is asked. */
export function systemHow(id: SystemId, status?: NetworkSystemStatus, replay?: boolean): string {
  if (replay) return "A replayed 511 recording, on its clock";
  if (id === "rail") return "Positions from 511 for a few trains; the rest from the timetable";
  const every = status?.everySeconds;
  const how = `${id === "bart" ? "BART's stop times" : "Positions from 511"}${every ? `, ${reportInterval(every)}` : ""}`;
  return id === "ferry" ? `${how}; the timetable when it has none` : how;
}

/** "reported 40 seconds ago" | "estimated from BART's stop times" | "estimated from 511's stop times" | "from the timetable" */
export function howKnownNet(v: NetworkVehicle, feed: string, now: number): string {
  let said: string;
  if (v.source === "timetable") said = "from the timetable";
  else if (v.source === "estimated") said = `estimated from ${feedOwner(feed)} stop times`;
  else {
    const at = Date.parse(v.asOf);
    const s = Number.isFinite(at) ? Math.max(0, Math.round((now - at) / 1000)) : null;
    said = s === null ? `reported by ${feedName(feed)}` : s < 5 ? "reported just now" : s < 60 ? `reported ${ago(s, "second")}` : `reported ${ago(Math.floor(s / 60), "minute")}`;
  }
  return v.provenance === "illustrative" ? `${said}, replayed (illustrative)` : said;
}

const clock = (iso: string): string | null => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }) : null;
};

/** One line for another system's picked train: "BART to Antioch · next stop Millbrae, expected 6:41 PM · estimated from BART's stop times". What the feed doesn't give is left out. */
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
