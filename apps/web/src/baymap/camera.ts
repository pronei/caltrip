// The new map's camera, as pure functions: where it may go, the three bands of zoom, the shortcuts' framings, the
// snap to a station, and the addresses that name them. Every *start* value from the spec is one named constant here.
import { distance, latOf, lonOf, mercX, mercY } from "../map/geo";
import type { LngLat, MapStation } from "../map/model";

/**
 * The camera's centre is held inside the Bay box, which is also the tiles' box (tools/map BAY_BBOX). The centre, not
 * the whole viewport: MapLibre's maxBounds would hold a 1440px-wide window at zoom 9.06 or closer and push the Line
 * framing's Gilroy under the sheet, so the controller passes `constrain` as MapLibre's transformConstrain instead.
 */
export const BOUNDS: [LngLat, LngLat] = [[-123.1, 36.9], [-121.2, 38.3]];
export const ZOOM = { min: 8, max: 15 } as const;
/** Far is under `middle`; middle runs to `near`; near is over it. */
export const BAND = { middle: 10.6, near: 12.5 } as const;
/** A gesture that ends at this zoom or closer, with a Caltrain station this near the centre, settles on it. */
export const SNAP = { zoom: 12.5, metres: 600 } as const;
/** An upright phone turns the Bay and Line framings so the line runs down the screen. */
export const PHONE_BEARING = -40;
/** At and above this width the sheet sits beside the map. */
export const WIDE = 900;
/** Area: about this far round the station. */
export const AREA_METRES = 1500;
/** Area never frames wider than this, so a snapped station stays inside the snap's range. */
export const AREA_MIN_ZOOM = 13;

export type Band = "far" | "middle" | "near";
export type Shortcut = "bay" | "line" | "area" | "station";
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

/** Bay: San Francisco to San Jose Diridon. Line: San Francisco to Gilroy. Both fit inside the padded viewport. */
export function framing(shortcut: "bay" | "line", stations: MapStation[], v: Viewport): Camera {
  const end = shortcut === "bay" ? stations.findIndex((s) => s.id === "san-jose-diridon") : stations.length - 1;
  return fit(stations.slice(0, (end < 0 ? stations.length - 1 : end) + 1).map((s) => s.at), v, startBearing(v));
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

/** The shortcut whose framing the camera sits at (centre within 2% of the viewport, zoom within 0.15, bearing within 3°), or null. */
export function shortcutAt(c: Camera, stations: MapStation[], v: Viewport, areaOf: string | null): Shortcut | null {
  if (near(c, framing("bay", stations, v), v, true)) return "bay";
  if (near(c, framing("line", stations, v), v, true)) return "line";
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
  if (s === "line") return "/map/#line";
  if (s === "bay" || !station) return "/map/";
  return s === "area" ? `/map/${station}/` : `/map/${station}/platforms/`;
}

export function parsePath(pathname: string, hash: string): { shortcut: Shortcut; station?: string } {
  const m = /^\/map(?:\/([a-z0-9-]+)(\/platforms)?)?\/?$/.exec(pathname);
  if (m?.[1]) return { shortcut: m[2] ? "station" : "area", station: m[1] };
  return { shortcut: hash === "#line" ? "line" : "bay" };
}
