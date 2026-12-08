// How a Caltrain train is drawn on the map: a numbered chip, or (on a phone, zoomed out) just its dot; and what its
// dot says about how sure the map is of its place, in the same five shapes as the kit's TrainMark and the sheet's key.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { TrainMarkState } from "@caltrip/ui";
import type { MapVehicle } from "../map/model";
import type { Band } from "./camera";

export type ChipMode = "chip" | "dot";

/** Caltrain trains are chips, except on a phone in the far band, where only the picked train keeps its chip. */
export function chipMode(b: Band, wide: boolean, picked: boolean): ChipMode {
  return wide || b !== "far" || picked ? "chip" : "dot";
}

/**
 * A report older than this is "getting old". It is the report's age, not the fetch interval, so it holds for any
 * number of keys (#219): with three or more the service fetches positions about every minute and a mark is rarely
 * past it; with one, about every 169 s (services/live README › The budget), so a mark spends the latter part of each
 * interval "getting old", which it is: the train has gone on 90 s or more since. The key says it in time ("in the last
 * 90 seconds"), never as an interval.
 */
export const AGEING_SECONDS = 90;

/**
 * The dot's state: the timetable, stop times, an old report, a fresh one. Never "picked": a picked train is drawn as
 * its badge (Badge.tsx), and the dot under it keeps saying what the map knows, for when the badge Departs.
 */
export function markState(v: MapVehicle, now: number): Exclude<TrainMarkState, "picked"> {
  if (v.provenance === "schedule") return "timetable";
  if (v.estimated) return "estimated";
  const at = Date.parse(v.asOf);
  return v.provenance === "live" && Number.isFinite(at) && now - at > AGEING_SECONDS * 1000 ? "ageing" : "reported";
}

/** Another system's train in the same shapes: the timetable, stop times, an old report, a fresh one. */
export function netMarkState(v: NetworkVehicle, now: number): Exclude<TrainMarkState, "picked"> {
  if (v.source === "timetable") return "timetable";
  if (v.source === "estimated") return "estimated";
  const at = Date.parse(v.asOf);
  return Number.isFinite(at) && now - at > AGEING_SECONDS * 1000 ? "ageing" : "reported";
}
