import type { FarePolicy } from "../core/types.ts";
import type { ScheduleData } from "../types.ts";

/** Caltrain's fares as a policy. Its zones are the schedule's zone numbers, not the feed's zone ids. */
export function caltrainFares(data: Pick<ScheduleData, "fares" | "reducedFares">): FarePolicy {
  return { kind: "zones", adult: data.fares, reduced: data.reducedFares };
}
