/**
 * Where the trains' positions came from, in words, for the live map's Line sheet and Now's line at a glance (#120):
 * one helper, so the two screens can't drift. Three cases: every position from 511, some (the rest estimated from
 * the published timetable), or none. Safe in islands: no runtime imports.
 */
import type { ProvenanceSource } from "@caltrip/ui";

/** How often 511 reports a train's position, said one way everywhere. */
export const REPORT_INTERVAL = "about every 5 minutes";

export function positionsNote(placed: number, total: number, source?: string | null): { source: ProvenanceSource; detail: string } {
  if (!placed || !total) return { source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." };
  const replay = source === "replay";
  const from = replay ? "a replayed 511 recording, on its clock" : `511, which reports them ${REPORT_INTERVAL}`;
  return {
    source: replay ? "illustrative" : "live",
    detail: placed >= total
      ? `${total === 1 ? "The one position is" : `All ${total} positions are`} from ${from}.`
      : `${placed} of ${total} positions are from ${from}; the rest are estimated from the published timetable.`,
  };
}
