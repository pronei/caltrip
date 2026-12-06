// What each system's card under On the map says (pane/OnTheMap.tsx, pane/systemKeys.tsx): its second line and its
// key's last line. Apart from ./words.ts, whose every-system words the map's core also uses, so these travel with the
// Bay mode's chunk and stay out of the first script of the pages that don't show the cards.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { reportInterval } from "../lib/positions";
import { NO_LIVE_DATA, systemNote } from "./words";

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

/**
 * A card's last line: how often the system is asked. `noRow` is said instead when the service sent no row for the
 * system (the vehicles stream, the scenario, no live service), so the line never claims 511 without one.
 */
export function systemHow(id: SystemId, status?: NetworkSystemStatus, replay?: boolean, noRow?: string): string {
  if (!status && noRow !== undefined) return noRow;
  if (replay) return "A replayed 511 recording, on its clock";
  if (id === "rail") return "Positions from 511 for a few trains; the rest from the timetable";
  const every = status?.everySeconds;
  const how = `${id === "bart" ? "BART's stop times" : "Positions from 511"}${every ? `, ${reportInterval(every)}` : ""}`;
  return id === "ferry" ? `${how}; the timetable when it has none` : how;
}
