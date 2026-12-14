// The network's GeoJSON for the map's sources, from /map/network.json, and Caltrain's trains from the network view in
// the terms the trains list, chips and words already read. Small: no data of its own.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { Live } from "../lib/live";
import type { StationRank, SystemId } from "@caltrip/data/network";
import type { Corridor } from "../map/corridor";
import { pointAt } from "../map/geo";
import type { LngLat, MapStation, MapVehicle } from "../map/model";
import type { TimetableFeed } from "../map/timetable";
import { showsAt, soloRow, type Row } from "./labels";
import type { PageNetwork } from "./server";
import { solo, type SystemsOn } from "./systems";

export type Feature<G, P> = { type: "Feature"; id?: string | number; properties: P; geometry: G };
export type FeatureCollection<G, P> = { type: "FeatureCollection"; features: Feature<G, P>[] };
export type LineString = { type: "LineString"; coordinates: LngLat[] };
export type Point = { type: "Point"; coordinates: LngLat };

export type LineProps = { id: string; system: SystemId; name: string; color: string; offset: number; solo: boolean; side: number };
/** `pad`: how far its name sits from its point, in ems. `solo`: its mark is drawn on its lines (soloStops.ts), not as the system's stop image. */
export type StopProps = { id: string; system: SystemId; name: string; rank: StationRank; named: boolean; pad?: number; solo?: boolean };

const KEY_ORDER = new Intl.Collator("en", { numeric: true });
const NONE: ReadonlySet<string> = new Set();
/**
 * The order of a system's lines: by name, as its key lists them (server.ts › systemLines) and as they sit side by
 * side with the system on alone, so a line keeps one place on the map and in the key.
 */
export function byKeyName(a: { name: string }, b: { name: string }): number {
  return KEY_ORDER.compare(a.name, b.name);
}

/**
 * The lines of every system that is on. With several on, one colour per system (the style's token: `color` is
 * empty) and no offsets. With one on, each line takes its own colour (empty where the agency publishes none: the
 * style draws it in its system's) and its place side by side with the others, in the key's order (its `slot`, from
 * server.ts › soloPlaces) and on the hand its `facing` gives, so lines that share track all show, the opposite way
 * round too. A line switched off on its own (`off`, systems.ts › Drawn) isn't drawn, nor its name; the others keep
 * their places.
 */
export function lineFeatures(n: PageNetwork, on: SystemsOn, solo: SystemId | null, off: ReadonlySet<string> = NONE): FeatureCollection<LineString, LineProps> {
  const lines = n.lines.filter((l) => on[l.system] && !off.has(l.id));
  const mine = solo ? lines.filter((l) => l.system === solo).sort(byKeyName) : [];
  // A network file from before slots (a device's cached copy) has none: such a line sits on its centreline.
  const offset = new Map(mine.map((l) => [l.id, (l.slot ?? 0) * l.facing]));
  const ordered = solo ? [...lines.filter((l) => l.system !== solo), ...mine] : lines;
  return {
    type: "FeatureCollection",
    features: ordered.map((l) => {
      const isSolo = l.system === solo;
      return {
        type: "Feature",
        properties: { id: l.id, system: l.system, name: l.name, color: isSolo ? l.color : "", offset: isSolo ? (offset.get(l.id) ?? 0) : 0, solo: isSolo, side: l.side },
        geometry: { type: "LineString", coordinates: l.shape },
      };
    }),
  };
}

/** A line's colour for a swatch on the page: the agency's, or its system's token where the agency publishes none. */
export function swatchColor(system: SystemId, color: string): string {
  return color || `var(--ct-system-${system})`;
}

/** The row a system on alone shows its stations by: from its stop spacing, or undefined (Caltrain's row) without one. */
export function soloShows(n: PageNetwork, only: SystemId | null): Row | undefined {
  const spacing = only && only !== "caltrain" ? n.spacing?.[only] : undefined;
  return spacing ? soloRow(spacing) : undefined;
}

/**
 * Other systems' stations whose mark shows at `zoom` (labels.ts › SHOW_FROM, by rank; a system that is the only one
 * on shows by its own stop spacing, soloRow), for systems that are on, each `named` where its name shows. Caltrain's
 * are the station marks, drawn from the corridor. A station with no rank (a device's network file from before WP22)
 * is a 2. `placed` gives a station drawn on its lines (one system on) the middle of its mark and its name's distance.
 * A station only lines switched off serve (`off`) isn't drawn; one on no line at all still is.
 */
export function stopFeatures(n: PageNetwork, on: SystemsOn, zoom: number, placed?: (id: string) => { at: LngLat; pad: number } | undefined, off: ReadonlySet<string> = NONE): FeatureCollection<Point, StopProps> {
  const only = solo(on);
  const row = soloShows(n, only);
  const features: FeatureCollection<Point, StopProps>["features"] = [];
  for (const s of n.stations) {
    if (s.system === "caltrain" || !on[s.system]) continue;
    if (off.size && s.on?.length && s.on.every(([i]) => off.has(n.lines[i]?.id ?? ""))) continue;
    const rank = s.rank ?? 2;
    if (!showsAt("mark", s.system, rank, zoom, only, row)) continue;
    const place = placed?.(s.id);
    features.push({
      type: "Feature",
      properties: { id: s.id, system: s.system, name: s.name, rank, named: showsAt("name", s.system, rank, zoom, only, row), ...(place && { pad: place.pad, solo: true }) },
      geometry: { type: "Point", coordinates: place?.at ?? s.at },
    });
  }
  return { type: "FeatureCollection", features };
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/**
 * The Caltrain entries as the list, chips and words read them: service and direction by train number from the
 * timetable slice (a number it doesn't have is kept, as a Local, its direction from its travel), and `between` and
 * `fraction` from the vehicle's `prev`, `next` and `alongM`. The line runs San Francisco (0 m) to Gilroy.
 */
export function caltrainFrom(net: NetworkVehicle[], feed: Pick<TimetableFeed, "schedule"> | null, corridor: Corridor): MapVehicle[] {
  const out: MapVehicle[] = [];
  const order = corridor.stations;
  const index = (id: string) => order.findIndex((st) => st.id === id);
  for (const v of net) {
    if (v.system !== "caltrain") continue;
    const train = Number(v.id);
    if (!Number.isInteger(train)) continue;
    const southbound = v.next ? v.next.alongM >= v.alongM && !(v.next.alongM === v.alongM && v.reverse) : !v.reverse;
    const t = feed?.schedule.train(train);
    const direction = t?.direction ?? (southbound ? "sb" : "nb");
    let between: [string, string];
    let fraction = 0;
    if (v.standing) between = [v.standing, v.standing];
    else if (v.next) {
      let from: MapStation | undefined = v.prev ? corridor.station(v.prev.station) : undefined;
      if (!from) {
        // First seen mid-run: the stop before its next one, the way it is going.
        const i = index(v.next.station);
        from = i < 0 ? undefined : order[i + (southbound ? -1 : 1)];
      }
      const fromM = v.prev?.alongM ?? from?.measure;
      if (!from || fromM === undefined || from.id === v.next.station) between = [v.next.station, v.next.station];
      else {
        fraction = clamp01((v.alongM - fromM) / (v.next.alongM - fromM));
        between = fraction >= 0.999 ? [v.next.station, v.next.station] : [from.id, v.next.station];
        if (fraction >= 0.999) fraction = 0;
      }
    } else {
      // No next stop: at the station nearest where it is.
      const near = order.reduce((a, b) => (Math.abs(b.measure - v.alongM) < Math.abs(a.measure - v.alongM) ? b : a), order[0]);
      between = [v.prev?.station ?? near.id, v.prev?.station ?? near.id];
    }
    const [lon, lat] = pointAt(corridor.line, corridor.measureOf({ between, fraction })).at as LngLat;
    const terminus = t?.stops.at(-1)?.stationId;
    out.push({
      train,
      lat,
      lon,
      between,
      fraction,
      asOf: v.asOf,
      provenance: v.source === "timetable" ? "schedule" : v.provenance,
      ...(v.source === "estimated" ? { estimated: "stop-times" as const } : {}),
      service: t?.service ?? "local",
      direction,
      boarding: Boolean(v.standing) && v.standing !== terminus,
    });
  }
  return out.sort((a, b) => a.train - b.train);
}

/**
 * Caltrain trains only the timetable places (511 has nothing on them), as network vehicles on Caltrain's line so the
 * layers draw them hollow and their chips ride them: the corridor's metres from San Francisco are the network line's
 * to within 0.2%. `asOf` is the timetable's moment, so each 15 s update glides them on.
 */
export function timetableVehicles(trains: MapVehicle[], corridor: Corridor, at: number): NetworkVehicle[] {
  const asOf = new Date(at).toISOString();
  return trains.map((t) => ({
    id: String(t.train),
    system: "caltrain",
    line: "caltrain",
    alongM: corridor.measureOf(t),
    reverse: t.direction === "nb",
    asOf,
    source: "timetable",
    ...(t.between[0] === t.between[1] ? { standing: t.between[0] } : {}),
    provenance: "schedule",
  }));
}

/**
 * The page's clock, as an offset to add to Date.now(): the service's, from the stream the page draws from (the
 * network view's, or with no network topic the vehicles stream's), from its heartbeat with 511 or a replay's
 * evening; 0 (the device's) with no service. To the second, so a heartbeat's latency doesn't nudge every mark.
 */
export function pageOffsetMs(net: Pick<Live, "status" | "clockOffsetMs" | "offsetMs"> | null, live: Pick<Live, "clockOffsetMs" | "offsetMs"> | null): number {
  const src = net && net.status !== "not-found" ? net : live;
  const ms = src?.clockOffsetMs ?? src?.offsetMs ?? 0;
  return Math.round(ms / 1000) * 1000 || 0;
}
