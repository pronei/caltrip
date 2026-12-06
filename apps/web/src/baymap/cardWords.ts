// What each system's card under On the map says (pane/OnTheMap.tsx, pane/systemKeys.tsx): its second line and its
// key's last line. Apart from ./words.ts, whose every-system words the map's core also uses, so these travel with the
// Bay mode's chunk and stay out of the first script of the pages that don't show the cards.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { reportInterval } from "../lib/positions";
import type { SystemsOn } from "./systems";
import { NO_LIVE_DATA, systemNote } from "./words";

const OFF: Partial<Record<SystemId, string>> = { ferry: "Off · San Francisco Bay Ferry, Golden Gate Ferry", rail: "Off · ACE, Capitol Corridor" };
const QUIET: Partial<Record<SystemId, string>> = { ferry: "On · no boats running right now", rail: "On · no trains running right now" };
/** What a quiet system with a timetable calls its next departure (BART, VTA and Muni have no timetable here). */
const NEXT: Partial<Record<SystemId, string>> = { ferry: "Next sailing", rail: "Next" };

/**
 * A card's second line. A quiet ferry or regional-rail card adds its next departure by the timetable when the service
 * sends one (`status.nextAt`), as `format` prints a clock time; without either it stops at "no boats running right now".
 */
export function cardNote(id: SystemId, o: { on: boolean; missing: boolean; status?: NetworkSystemStatus; replay?: boolean; format?: (iso: string) => string }): string {
  if (o.missing) return "Not in this week's data";
  if (!o.on) return OFF[id] ?? "Off";
  const s = o.status;
  const note = s ? systemNote(s, o.replay) : NO_LIVE_DATA;
  // The row's own rule says when there is no live data; a fresh feed with nothing on it is a quiet system instead.
  const fresh = s && !s.stale && s.asOf !== null && s.positions !== "none";
  if (note !== NO_LIVE_DATA || !fresh) return note;
  const quiet = QUIET[id] ?? "On · nothing running right now";
  const next = NEXT[id] && s.nextAt && o.format ? o.format(s.nextAt) : "";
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

/**
 * A card's last line: how often the system is asked. `noRow` is said instead when the service sent no row for the
 * system (the vehicles stream, the scenario, no live service), so the line never claims 511 without one.
 */
export function systemHow(id: SystemId, status?: NetworkSystemStatus, replay?: boolean, noRow?: string): string {
  if (!status && noRow !== undefined) return noRow;
  if (replay) return "A replayed 511 recording, on its clock";
  if (id === "rail") return "Positions from 511 for a few trains; the rest from the timetable";
  const every = status?.everySeconds;
  const how = `${id === "bart" ? "BART’s stop times" : "Positions from 511"}${every ? `, ${reportInterval(every)}` : ""}`;
  return id === "ferry" ? `${how}; the timetable when it has none` : how;
}
