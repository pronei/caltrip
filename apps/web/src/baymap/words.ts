// Trains in words: where a train is and how the map knows, said the same way in the trains list, on each train's
// button on the map, and in the picked train's card.
import type { Corridor } from "../map/corridor";
import { SERVICE_NAME, type MapVehicle } from "../map/model";

/** "at Millbrae", "between Hillsdale and Belmont", "approaching Palo Alto" (more than 85% of the way there). */
export function whereIs(corridor: Corridor, v: MapVehicle): string {
  const name = (id: string) => corridor.station(id)?.name ?? id;
  const [a, b] = v.between;
  // `between: [a, a]` is the service's way of saying the train is at a stop (its first or last, or standing).
  if (a === b) return `at ${name(a)}`;
  if (v.fraction > 0.85) return `approaching ${name(b)}`;
  return `between ${name(a)} and ${name(b)}`;
}

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

/** "reported 40 seconds ago", "estimated from 511's stop times", "from the timetable". */
export function howKnown(v: MapVehicle, now: number): string {
  if (v.provenance === "schedule") return "from the timetable";
  if (v.provenance === "illustrative") return "illustrative position";
  if (v.estimated) return "estimated from 511's stop times";
  const at = Date.parse(v.asOf);
  if (!Number.isFinite(at)) return "reported by 511";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "reported just now";
  return s < 60 ? `reported ${ago(s, "second")}` : `reported ${ago(Math.floor(s / 60), "minute")}`;
}

/** "Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago" */
export function trainSaid(corridor: Corridor, v: MapVehicle, now: number): string {
  return `${v.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[v.service]} ${v.train}, ${whereIs(corridor, v)}, ${howKnown(v, now)}`;
}
