// Words for where trains are: the map's text equivalent, read by screen readers and shown wherever a list is clearer.
import type { Corridor } from "./corridor";
import { SERVICE_NAME, type MapVehicle } from "./model";

export function whereIs(corridor: Corridor, p: MapVehicle): string {
  const a = corridor.station(p.between[0])?.name ?? p.between[0];
  const b = corridor.station(p.between[1])?.name ?? p.between[1];
  if (p.between[0] === p.between[1]) return p.boarding ? `at ${a}` : `arrived at ${a}`;
  if (p.fraction >= 0.7) return `approaching ${b}`;
  if (p.fraction <= 0.25) return `leaving ${a}`;
  return `between ${a} and ${b}`;
}

export function describeTrain(corridor: Corridor, p: MapVehicle): string {
  // A position the live service placed from 511's stop times (its reported one contradicted them, #122) says so.
  const estimated = p.estimated && p.provenance !== "schedule" ? ", estimated from 511's stop times" : "";
  return `${p.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[p.service]} ${p.train}, ${whereIs(corridor, p)}${estimated}`;
}

/** Trains between a station's two neighbours: the ones the Area tier shows around it. */
export function trainsNear(corridor: Corridor, stationId: string, vehicles: MapVehicle[]): MapVehicle[] {
  const s = corridor.station(stationId);
  if (!s) return [];
  const around = corridor.neighbours(stationId);
  const lo = Math.min(s.measure, ...around.map((n) => n.measure)), hi = Math.max(s.measure, ...around.map((n) => n.measure));
  return vehicles.filter((p) => {
    const m = corridor.measureOf(p);
    return m >= lo && m <= hi;
  });
}
