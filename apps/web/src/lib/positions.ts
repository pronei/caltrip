/**
 * Where the trains' positions came from, in words, for the live map's Line sheet and Now's line at a glance (#120):
 * one helper, so the two screens can't drift. Each position is 511's (a reported fix), estimated from 511's stop
 * times (the live service does this when 511's position contradicts its own stop updates, #122), or estimated from
 * the published timetable (`provenance: "schedule"`). Safe in islands: no runtime imports.
 */
import type { ProvenanceSource } from "@caltrip/ui";
import { SET_ASIDE_MINUTES, type Heard } from "./heard";

/**
 * How often the live service fetches positions, in words (#161): it depends on how many keys it has, so it comes from
 * the network view's `everySeconds`. Under 45 s: "about every N seconds" (N to the nearest 5); up to 90 s: "about
 * every minute"; longer: "about every N minutes". Without it (Now holds the `vehicles` view, which has no interval),
 * words true for any number of keys (#219): "every minute or so, and sometimes less often", as Now's InfoTip says;
 * with one key the service fetches about every 169 s (services/live README › The budget).
 */
export const UNKNOWN_INTERVAL = "every minute or so, and sometimes less often";

export function reportInterval(everySeconds?: number): string {
  if (!everySeconds || !Number.isFinite(everySeconds)) return UNKNOWN_INTERVAL;
  if (everySeconds >= 45 && everySeconds <= 90) return "about every minute";
  if (everySeconds < 45) return `about every ${Math.max(5, Math.round(everySeconds / 5) * 5)} seconds`;
  return `about every ${Math.round(everySeconds / 60)} minutes`;
}

/** What `positionsNote` needs of a position: the map's vehicles and the strip's trains both have it. */
export type PositionSource = { provenance: string; estimated?: string | boolean };

/** A position placed from 511's stop times rather than reported. */
export const fromStopTimes = (p: PositionSource) => p.provenance !== "schedule" && Boolean(p.estimated);

const TIMETABLE = "Train positions are estimated from the published timetable";

/**
 * With no position from 511, what the page knows of 511 (#240): that it has none only once it has answered with a
 * current view; that its live positions aren't current when the view isn't; that its last report is too old to use once
 * the map has set it aside (#234); that nothing has come from it yet while the stream is connecting or hasn't
 * answered; nothing at all without a live service (or a caller that doesn't say).
 */
function noneFrom511(heard: Heard | undefined, replay: boolean): string {
  if (heard === "answered") return replay ? `${TIMETABLE}; the replayed 511 recording has none at this point.` : `${TIMETABLE}; 511 has none right now.`;
  // Not "had none": a stale Caltrain feed's positions are left out of the view, however many its last report had.
  if (heard === "stale") return `${TIMETABLE}; 511's live positions aren't current.`;
  if (heard === "old") return `${TIMETABLE}; 511's last report is more than ${SET_ASIDE_MINUTES} minutes old, so it isn't used.`;
  if (heard === "waiting" || heard === "unheard") return `${TIMETABLE}; live positions from 511 haven't reached the page yet.`;
  return `${TIMETABLE}.`;
}

/**
 * The positions' source line. `heard` is what the page has heard on the stream the positions come from
 * (`lib/live.ts` › `heardFrom`): it decides what is said about 511 when none of the positions are 511's.
 */
export function positionsNote(positions: readonly PositionSource[], source?: string | null, everySeconds?: number, heard?: Heard): { source: ProvenanceSource; detail: string } {
  const total = positions.length;
  const estimated = positions.filter(fromStopTimes).length;
  const reported = positions.filter((p) => p.provenance !== "schedule").length - estimated;
  const replay = source === "replay";
  if (!reported && !estimated) return { source: "schedule", detail: noneFrom511(heard, replay) };
  const from = replay ? "a replayed 511 recording, on its clock" : `511, which reports them ${reportInterval(everySeconds)}`;
  const times = replay ? "the recording's stop times" : "511's stop times";
  const rest = total - reported - estimated;
  const parts: string[] = [];
  const of = (k: number) => (k >= total ? (total === 1 ? "The one position is" : `All ${total} positions are`) : `${k} of ${total} positions ${k === 1 ? "is" : "are"}`);
  if (reported) parts.push(`${of(reported)} from ${from}`);
  if (estimated) {
    const lead = reported ? (estimated === 1 ? "1 is" : `${estimated} are`) : of(estimated);
    parts.push(`${lead} estimated from ${times}, which ${estimated === 1 ? "its reported position" : "their reported positions"} contradicted`);
  }
  if (rest) parts.push("the rest are estimated from the published timetable");
  return { source: replay ? "illustrative" : "live", detail: `${parts.join("; ")}.` };
}
