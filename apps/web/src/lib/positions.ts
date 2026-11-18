/**
 * Where the trains' positions came from, in words, for the live map's Line sheet and Now's line at a glance (#120):
 * one helper, so the two screens can't drift. Each position is 511's (a reported fix), estimated from 511's stop
 * times (the live service does this when 511's position contradicts its own stop updates, #122), or estimated from
 * the published timetable (`provenance: "schedule"`). Safe in islands: no runtime imports.
 */
import type { ProvenanceSource } from "@caltrip/ui";

/** How often 511 reports a train's position, said one way everywhere. */
export const REPORT_INTERVAL = "about every 5 minutes";

/** What `positionsNote` needs of a position: the map's vehicles and the strip's trains both have it. */
export type PositionSource = { provenance: string; estimated?: string | boolean };

/** A position placed from 511's stop times rather than reported. */
export const fromStopTimes = (p: PositionSource) => p.provenance !== "schedule" && Boolean(p.estimated);

export function positionsNote(positions: readonly PositionSource[], source?: string | null): { source: ProvenanceSource; detail: string } {
  const total = positions.length;
  const estimated = positions.filter(fromStopTimes).length;
  const reported = positions.filter((p) => p.provenance !== "schedule").length - estimated;
  if (!reported && !estimated) return { source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." };
  const replay = source === "replay";
  const from = replay ? "a replayed 511 recording, on its clock" : `511, which reports them ${REPORT_INTERVAL}`;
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
