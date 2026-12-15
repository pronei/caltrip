// The new map's camera, as pure functions: where it may go, the three bands of zoom, the shortcuts' framings, the
// snap to a station, and the addresses that name them. Every *start* value from the spec is one named constant here.
import { SYSTEMS, type SystemId } from "@caltrip/data/network";
import { distance, latOf, lonOf, mercX, mercY } from "../map/geo";
import type { LngLat, MapStation } from "../map/model";

/**
 * The camera's centre is held inside the Bay box, which is also the tiles' box (tools/map BAY_BBOX). The centre, not
 * the whole viewport: MapLibre's maxBounds would hold a 1440px-wide window at zoom 9.06 or closer and push Gilroy
 * under the sheet, so the controller passes `constrain` as MapLibre's transformConstrain instead. Gilroy, Antioch and
 * the rest stay a drag away.
 */
export const BOUNDS: [LngLat, LngLat] = [[-123.1, 36.9], [-121.2, 38.3]];
/**
 * The ring of the Bay, which Bay frames (start values): San Francisco, the Peninsula, San Jose, and the East Bay up to
 * Oakland. Gilroy, Antioch, Pittsburg and Richmond are outside it.
 */
export const RING: [LngLat, LngLat] = [[-122.52, 37.3], [-121.85, 37.86]];
export const ZOOM = { min: 8, max: 15 } as const;
/**
 * Where a zoom button's ease should end. A tap adds a step to where the camera is heading, not to the last frame drawn:
 * while an ease from the buttons is running, that frame is only part of the way, so two quick taps would aim the second
 * ease at the first one's frame plus one, short of the second step (and of the snap at 12.5). `heading` is the end of
 * the ease running now, or null when none is; the result stays inside the zoom range.
 */
export function zoomGoal(drawn: number, heading: number | null, steps: 1 | -1): number {
  return Math.min(ZOOM.max, Math.max(ZOOM.min, (heading ?? drawn) + steps));
}
/** Far is under `middle`; middle runs to `near`; near is over it. */
export const BAND = { middle: 10.6, near: 12.5 } as const;
/** A gesture that ends at this zoom or closer, with a Caltrain station this near the centre, settles on it. */
export const SNAP = { zoom: 12.5, metres: 600 } as const;
/**
 * An upright phone turns the Bay framing so the Peninsula runs down the screen. 40° (WP17) became 30° with the ring:
 * with the East Bay in frame, 40° pushed the Peninsula's names off the left edge and 20° left the ring small.
 */
export const PHONE_BEARING = -30;
/** At and above this width the sheet sits beside the map. */
export const WIDE = 900;
/** Area: about this far round the station. */
export const AREA_METRES = 1500;
/** Area never frames wider than this, so a snapped station stays inside the snap's range. */
export const AREA_MIN_ZOOM = 13;

export type Band = "far" | "middle" | "near";
/** Widest to nearest: Bay, Lines (the schematic of the same ground, /map/lines/), Area, Station. */
export type Shortcut = "bay" | "lines" | "area" | "station";
/** Each system's lines inside RING, as a hull's points (baymap/server.ts `ringExtents`, at build time). */
export type Extents = Partial<Record<SystemId, LngLat[]>>;
export type Camera = { center: LngLat; zoom: number; bearing: number };
export type Viewport = { width: number; height: number; padding: { top: number; right: number; bottom: number; left: number } };

/** MapLibre's transformConstrain: the centre inside BOUNDS, the zoom inside ZOOM. */
export function constrain(center: { lng: number; lat: number }, zoom: number): { center: LngLat; zoom: number } {
  const [[w, sth], [e, n]] = BOUNDS;
  return { center: [Math.min(e, Math.max(w, center.lng)), Math.min(n, Math.max(sth, center.lat))], zoom: Math.min(ZOOM.max, Math.max(ZOOM.min, zoom)) };
}

export function band(zoom: number): Band {
  return zoom < BAND.middle ? "far" : zoom <= BAND.near ? "middle" : "near";
}

/** An upright phone starts turned; anything wide, or a phone on its side, starts north-up. */
export function startBearing(v: Pick<Viewport, "width" | "height">): number {
  return v.width < WIDE && v.height > v.width ? PHONE_BEARING : 0;
}

const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));
const inner = (v: Viewport) => ({ w: Math.max(1, v.width - v.padding.left - v.padding.right), h: Math.max(1, v.height - v.padding.top - v.padding.bottom) });

/** The camera that fits points into the padded viewport at a bearing (the points turned, not their bounding box). */
export function fit(points: LngLat[], v: Viewport, bearing: number): Camera {
  const r = (bearing * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [lon, lat] of points) {
    const x = mercX(lon), y = mercY(lat);
    // World offsets appear on screen turned by −bearing.
    const sx = x * cos + y * sin, sy = -x * sin + y * cos;
    x0 = Math.min(x0, sx), x1 = Math.max(x1, sx), y0 = Math.min(y0, sy), y1 = Math.max(y1, sy);
  }
  const { w, h } = inner(v);
  const scale = Math.min(w / Math.max(1e-9, x1 - x0), h / Math.max(1e-9, y1 - y0));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { center: [lonOf(cx * cos - cy * sin), latOf(cx * sin + cy * cos)], zoom: clampZoom(Math.log2(scale / 512)), bearing };
}

const RING_CORNERS: LngLat[] = [RING[0], [RING[1][0], RING[0][1]], RING[1], [RING[0][0], RING[1][1]]];

/**
 * What Bay frames: the lines of every switched-on system inside the ring. With none on, the whole ring: every
 * system's lines in it (the box's own corners, turned on a phone, would widen the frame to take in Richmond).
 */
export function bayPoints(extents: Extents, on: Partial<Record<SystemId, boolean>>): LngLat[] {
  const pick = (ids: readonly SystemId[]) => ids.flatMap((id) => extents[id] ?? []);
  const pts = pick(SYSTEMS.filter((id) => on[id]));
  if (pts.length) return pts;
  const all = pick(SYSTEMS);
  return all.length ? all : RING_CORNERS;
}

/** Bay: the ring of the Bay, fitted to the systems that are on, inside the padded viewport; turned on an upright phone. */
export function bayFraming(extents: Extents, on: Partial<Record<SystemId, boolean>>, v: Viewport): Camera {
  return fit(bayPoints(extents, on), v, startBearing(v));
}

/** Area: the station and about 1.5 km round it, at whatever bearing the map has. */
export function areaFraming(station: MapStation, v: Viewport, bearing: number): Camera {
  const { w, h } = inner(v);
  const metresPerPixel = AREA_METRES / (Math.min(w, h) / 2);
  const zoom = Math.log2((2 * Math.PI * 6378137 * Math.cos((station.at[1] * Math.PI) / 180)) / (512 * metresPerPixel));
  return { center: station.at, zoom: Math.min(ZOOM.max, Math.max(AREA_MIN_ZOOM, zoom)), bearing };
}

const near = (a: Camera, b: Camera, v: Viewport, bearing: boolean) => {
  const k = 512 * 2 ** a.zoom;
  const px = Math.hypot((mercX(a.center[0]) - mercX(b.center[0])) * k, (mercY(a.center[1]) - mercY(b.center[1])) * k);
  const turn = Math.abs((((a.bearing - b.bearing) % 360) + 540) % 360 - 180);
  return px <= 0.02 * Math.max(v.width, v.height) && Math.abs(a.zoom - b.zoom) <= 0.15 && (!bearing || turn <= 3);
};

/** The shortcut whose framing the camera sits at (centre within 2% of the viewport, zoom within 0.15, bearing within 3°), or null. `bay` is Bay's framing for the systems on now. */
export function shortcutAt(c: Camera, stations: MapStation[], v: Viewport, areaOf: string | null, bay: Camera): Shortcut | null {
  if (near(c, bay, v, true)) return "bay";
  const st = areaOf ? stations.find((s) => s.id === areaOf) : undefined;
  if (st && near(c, areaFraming(st, v, c.bearing), v, false)) return "area";
  return null;
}

/** The Caltrain station to snap to when a gesture ends here, or null. */
export function snapTarget(c: Camera, stations: MapStation[]): string | null {
  if (c.zoom < SNAP.zoom) return null;
  let best: string | null = null, bestM: number = SNAP.metres;
  for (const s of stations) {
    const m = distance(s.at, c.center);
    if (m <= bestM) (best = s.id), (bestM = m);
  }
  return best;
}

export function shortcutPath(s: Shortcut, station?: string): string {
  if (s === "lines") return "/map/lines/";
  if (s === "bay" || !station) return "/map/";
  return s === "area" ? `/map/${station}/` : `/map/${station}/platforms/`;
}

/**
 * The shortcut an address names. `/map/lines/` is Lines, read before a station's address (no station's id is `lines`).
 * `/map/#line` (the retired Line view) is Bay, so old links still open the map.
 */
export function parsePath(pathname: string): { shortcut: Shortcut; station?: string } {
  if (/^\/map\/lines\/?$/.test(pathname)) return { shortcut: "lines" };
  const m = /^\/map(?:\/([a-z0-9-]+)(\/platforms)?)?\/?$/.exec(pathname);
  if (m?.[1]) return { shortcut: m[2] ? "station" : "area", station: m[1] };
  return { shortcut: "bay" };
}
