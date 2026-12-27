// Positions along the line for the kit's LineStrip ("the line at a glance" on Now): each station's offset (0 at San
// Francisco, 1 at Gilroy, by distance along the drawn line from tools/map's corridor.json) and each train's offset
// between the two stations it is between. Browser-safe and small: the island gets the stations' offsets as props
// (worked out at build time from map/server's mapStations) and never imports corridor.json or the schedule; it
// loads this module (and the strip with it) after hydration.
import type { LineStripStation, LineStripTrain } from "@caltrip/ui";
import type { MapStation, MapVehicle } from "../map/model";
import { placeWords, type RunEnd } from "./train-place";

// The strip itself and the map's timetable code, so Now's island loads them with the positions, after hydration, and
// not in its first script.
export { LineStrip } from "@caltrip/ui";
export { delays, timetableFeed, vehiclesAt, withLiveVehicles } from "../map/timetable";
export { runEnd } from "./train-run";

/** The 30 stations as the strip draws them: their share of the line's length, and whether Express trains stop. */
export function lineStations(stations: Pick<MapStation, "id" | "name" | "express" | "measure">[]): LineStripStation[] {
  const length = Math.max(...stations.map((s) => s.measure)) || 1;
  return stations.map((s) => ({ id: s.id, name: s.name, express: s.express, offset: Math.round((s.measure / length) * 10_000) / 10_000 }));
}

const chip = (s: MapVehicle["service"]): LineStripTrain["service"] => (s === "express" || s === "limited" ? s : "local");
/** The two services drawn as Locals, in words (map/model's SERVICE_NAME; a value import from there would split that
 * module out of the map's first script). */
const DRAWN_AS_LOCAL: Partial<Record<MapVehicle["service"], string>> = { weekend: "Weekend Local", "south-county": "South County" };

/**
 * The strip's trains from the map's vehicles (the timetable's estimates with 511's positions over them, some of
 * those estimated from 511's stop times):
 * where each is along the line, in words too (the map's: lib/train-place.ts), and its delay where one is known
 * (`delays`, minutes by train). `endOf` says which are at an end of their run (`runEnd`).
 * A train between stations the strip doesn't draw (Stanford, on event days) is left off.
 */
export function stripTrains(line: LineStripStation[], vehicles: MapVehicle[], delays: ReadonlyMap<number, number> = new Map(), endOf?: (v: MapVehicle) => RunEnd | null): LineStripTrain[] {
  const at = new Map(line.map((s) => [s.id, s]));
  const out: LineStripTrain[] = [];
  for (const v of vehicles) {
    const a = at.get(v.between[0]), b = at.get(v.between[1]);
    if (!a || !b) continue;
    const offset = a === b ? a.offset : a.offset + (b.offset - a.offset) * Math.min(1, Math.max(0, v.fraction));
    const where = placeWords(v, (id) => at.get(id)?.name ?? id, endOf?.(v));
    const delay = delays.get(v.train);
    out.push({
      train: v.train,
      offset,
      direction: v.direction,
      service: chip(v.service),
      ...(DRAWN_AS_LOCAL[v.service] ? { serviceName: DRAWN_AS_LOCAL[v.service] } : {}),
      provenance: v.provenance,
      // Placed from 511's stop times because 511's position contradicted them (#122): hollow, and said so.
      ...(v.estimated ? { estimated: true } : {}),
      where: v.boarding ? `${where}, doors open` : where,
      ...(delay && delay > 0 ? { delayMinutes: delay } : {}),
    });
  }
  return out;
}
