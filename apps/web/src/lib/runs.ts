// Which run of a train matters now, for the Ride island: a lazy chunk, so the calendar code isn't in the page's first
// script.
import { localParts, runsOn, serviceTimeToEpoch, shiftDate } from "@caltrip/data";
import type { RideRun, Run } from "../islands/RideIsland";

/** The run that matters at `now`: under way, or the next to start, up to a week ahead. */
export function pickRun(runs: RideRun[], now: number): Run | null {
  const today = localParts(now).date;
  let best: Run | null = null;
  for (let k = -1; k <= 8; k++) {
    const date = shiftDate(today, k);
    for (const r of runs) {
      const ts = r.times.filter((t): t is string => Boolean(t));
      if (ts.length < 2 || !runsOn(r.calendar, date)) continue;
      if (serviceTimeToEpoch(date, ts.at(-1)!) + 30 * 60_000 < now) continue;
      const first = serviceTimeToEpoch(date, ts[0]!);
      if (!best || first < best.first) best = { date, times: r.times, first, dayStart: serviceTimeToEpoch(date, "00:00") };
    }
  }
  return best;
}
