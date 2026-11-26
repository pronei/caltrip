/**
 * Where the trains' positions came from, in words, for the live map's Line sheet and Now's line at a glance (#120):
 * one helper, so the two screens can't drift. Each position is 511's (a reported fix), estimated from 511's stop
 * times (the live service does this when 511's position contradicts its own stop updates, #122), or estimated from
 * the published timetable (`provenance: "schedule"`). Safe in islands: no runtime imports.
 */
import type { ProvenanceSource } from "@caltrip/ui";

/**
 * How often the live service fetches positions, in words (#161): it depends on how many keys it has, so it comes from
 * the network view's `everySeconds`. Under 45 s: "about every N seconds" (N to the nearest 5); up to 90 s: "about
 * every minute"; longer: "about every N minutes". Without it, "about every minute" (the default with three or more
 * keys).
 */
export function reportInterval(everySeconds?: number): string {
  if (!everySeconds || !Number.isFinite(everySeconds) || (everySeconds >= 45 && everySeconds <= 90)) return "about every minute";
  if (everySeconds < 45) return `about every ${Math.max(5, Math.round(everySeconds / 5) * 5)} seconds`;
  return `about every ${Math.round(everySeconds / 60)} minutes`;
}

/** What `positionsNote` needs of a position: the map's vehicles and the strip's trains both have it. */
export type PositionSource = { provenance: string; estimated?: string | boolean };

/** A position placed from 511's stop times rather than reported. */
export const fromStopTimes = (p: PositionSource) => p.provenance !== "schedule" && Boolean(p.estimated);

export function positionsNote(positions: readonly PositionSource[], source?: string | null, everySeconds?: number): { source: ProvenanceSource; detail: string } {
  const total = positions.length;
  const estimated = positions.filter(fromStopTimes).length;
  const reported = positions.filter((p) => p.provenance !== "schedule").length - estimated;
  if (!reported && !estimated) return { source: "schedule", detail: "Train positions are estimated from the published timetable; 511 has none right now." };
  const replay = source === "replay";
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
