// What each system's card under On the map says (pane/OnTheMap.tsx, pane/systemKeys.tsx): its second line and its
// key's last line. Apart from ./words.ts, whose every-system words the map's core also uses, so these travel with the
// Bay mode's chunk and stay out of the first script of the pages that don't show the cards.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { SET_ASIDE_MINUTES, type Heard } from "../lib/heard";
import { reportInterval } from "../lib/positions";
import type { SystemsOn } from "./systems";
import { NO_LIVE_DATA, systemNote } from "./words";

/** A card's note, and its key's last line, while the network stream is connecting. */
export const GETTING_LIVE = "Getting live data…";
/**
 * The same once the stream has gone 3 s without answering, or failed once before its first view (#240): the page
 * has heard nothing, so nothing is said about the feed. It still may answer, and the card's words change when it does.
 */
export const LIVE_UNHEARD = "Live data hasn’t reached the page yet";
/** The same once the page has set aside a view far behind its clock (#234): there was live data, and it is old. */
export const LIVE_OLD = `Live data is more than ${SET_ASIDE_MINUTES} minutes old`;
const OFF: Partial<Record<SystemId, string>> = { ferry: "Off · San Francisco Bay Ferry, Golden Gate Ferry", rail: "Off · ACE, Capitol Corridor" };
/**
 * A fresh feed with nothing on it says only that: zero positions isn't nothing running (one poll had 6 ferry trips
 * with positions against 14 with predictions). BART is placed from its own stop times; the others from 511's positions.
 */
const QUIET: Partial<Record<SystemId, string>> = { bart: "On · no trains in BART’s stop times right now" };
/** What a quiet system with a timetable calls its next departure (BART, VTA and Muni have no timetable here). */
const NEXT: Partial<Record<SystemId, string>> = { ferry: "Next sailing", rail: "Next" };

/**
 * A card's second line. Without a row, by what the page has heard on the network stream (`heard`): "Getting live
 * data…" while it is connecting, "Live data hasn’t reached the page yet" while it hasn't answered, "Live data is more
 * than 10 minutes old" once the page has set its view aside (#234), "No live data right now" once it has answered
 * without one, or with no live service. A quiet ferry or regional-rail card adds its next
 * departure by the timetable when the service sends one (`status.nextAt`) and it is still ahead of the page's clock
 * (`now`), as `format` prints a clock time; otherwise it stops at "no positions from 511 right now".
 */
export function cardNote(id: SystemId, o: { on: boolean; missing: boolean; status?: NetworkSystemStatus; replay?: boolean; format?: (iso: string) => string; now?: number; heard?: Heard }): string {
  if (o.missing) return "Not in this week’s data";
  if (!o.on) return OFF[id] ?? "Off";
  const s = o.status;
  // No row yet is not no row: until the stream has answered, nothing is said about live data.
  if (!s && o.heard === "waiting") return GETTING_LIVE;
  if (!s && o.heard === "unheard") return LIVE_UNHEARD;
  if (!s && o.heard === "old") return LIVE_OLD;
  const note = s ? systemNote(s, o.replay) : NO_LIVE_DATA;
  // The row's own rule says when there is no live data; a fresh feed with nothing on it is a quiet system instead.
  const fresh = s && !s.stale && s.asOf !== null && s.positions !== "none";
  if (note !== NO_LIVE_DATA || !fresh) return note;
  const quiet = QUIET[id] ?? "On · no positions from 511 right now";
  // A view held while the stream is down keeps its nextAt: once the page's clock has passed it, it isn't said.
  const ahead = s.nextAt !== undefined && o.now !== undefined && Date.parse(s.nextAt) > o.now;
  const next = NEXT[id] && ahead && o.format ? o.format(s.nextAt!) : "";
  return next ? `${quiet}. ${NEXT[id]} ${next}, by the timetable` : quiet;
}

/** How the status line agrees with a system: Ferries are plural and run routes; every other system is one name with lines. */
const SOLO: Partial<Record<SystemId, { is: string; its: string; lines: string }>> = { ferry: { is: "are", its: "their", lines: "routes" } };

/** The status line under the cards: which system is alone, or that none is on; "" for any other set. */
export function setStatus(on: SystemsOn): string {
  const ids = SYSTEMS.filter((id) => on[id]);
  if (!ids.length) return "Every system is off. The map shows streets and water only.";
  if (ids.length > 1) return "";
  const w = SOLO[ids[0]] ?? { is: "is", its: "its", lines: "lines" };
  return `Only ${SYSTEM_NAME[ids[0]]} ${w.is} on, so each of ${w.its} ${w.lines} is drawn in its own colour. Switch another system on and each system goes back to one colour.`;
}

/** Ferries and Regional rail have timetables, but nothing places a boat or a train 511 doesn't report: it isn't drawn. */
const UNREPORTED: Partial<Record<SystemId, string>> = { ferry: "boats 511 doesn’t report aren’t drawn", rail: "trains 511 doesn’t report aren’t drawn" };

/**
 * A card's last line: how often the system is asked. `noRow` is said instead when the service sent no row for the
 * system (the vehicles stream, the scenario, no live service), so the line never claims 511 without one.
 */
export function systemHow(id: SystemId, status?: NetworkSystemStatus, replay?: boolean, noRow?: string): string {
  if (!status && noRow !== undefined) return noRow;
  if (replay) return "A replayed 511 recording, on its clock";
  const every = status?.everySeconds;
  const how = `${id === "bart" ? "BART’s stop times" : "Positions from 511"}${every ? `, ${reportInterval(every)}` : ""}`;
  return UNREPORTED[id] ? `${how}; ${UNREPORTED[id]}` : how;
}
