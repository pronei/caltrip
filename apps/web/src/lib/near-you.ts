/**
 * Near you, for the station bar's pickers: the device's position, asked for only on a tap, turned at once into the two
 * nearest stations with trains (straight-line, Caltrain only), and kept nowhere. Loaded on that tap, not with the page.
 */
import { nearestStops } from "@caltrip/data";
import { locate, miles, type LocateError } from "./places";

/** What the picker says when there is no position; it lists stations, so the way on is typing one. */
const COPY: Record<LocateError, string> = {
  refused: "Location is turned off for this site. Type a station instead.",
  unavailable: "Your device couldn’t tell where you are. Type a station instead.",
  timeout: "Finding your location took too long. Type a station instead.",
  unsupported: "This browser can’t share your location. Type a station instead.",
  offline: "Finding stations near you needs a connection. Type a station instead.",
};

/** The two stations with trains nearest the device, nearest first, each with its distance ("0.4 mi"). Rejects with a sentence. */
export function nearYou(stations: { id: string; name: string; lat: number; lon: number; unserved?: string }[]): Promise<{ id: string; distance: string }[]> {
  const stops = stations.filter((x) => !x.unserved).map((x) => ({ ...x, agency: "caltrain" as const }));
  return locate().then(
    (here) => nearestStops(here, stops, 2).map((n) => ({ id: n.stop.id, distance: miles(n.metres) })),
    (why: LocateError) => Promise.reject(COPY[why] ?? COPY.unavailable),
  );
}
