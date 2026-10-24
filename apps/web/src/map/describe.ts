// Words for where trains are: the map's text equivalent, read by screen readers and shown wherever a list is clearer.
import { neighbours, station } from "./data";
import { measureOf } from "./data/replay";
import { SERVICE_NAME, type VehiclePosition } from "./data/types";

export function whereIs(p: VehiclePosition): string {
  const a = station(p.between[0])?.name ?? p.between[0];
  const b = station(p.between[1])?.name ?? p.between[1];
  if (p.boarding) return `at ${a}`;
  if (p.fraction >= 1) return `arrived at ${b}`;
  if (p.fraction >= 0.7) return `approaching ${b}`;
  if (p.fraction <= 0.25) return `leaving ${a}`;
  return `between ${a} and ${b}`;
}

export function describeTrain(p: VehiclePosition): string {
  return `${p.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[p.service]} ${p.train}, ${whereIs(p)}`;
}

/** Trains between a station's two neighbours: the ones the Area tier shows around it. */
export function trainsNear(stationId: string, positions: VehiclePosition[]): VehiclePosition[] {
  const s = station(stationId);
  if (!s) return [];
  const around = neighbours(stationId);
  const lo = Math.min(s.measure, ...around.map((n) => n.measure)), hi = Math.max(s.measure, ...around.map((n) => n.measure));
  return positions.filter((p) => {
    const m = measureOf(p);
    return m >= lo && m <= hi;
  });
}
