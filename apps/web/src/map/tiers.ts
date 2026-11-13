// The three snapped tiers: what each shows, where its camera goes, and the URL that names it.
import type { Corridor } from "./corridor";
import type { LngLat } from "./model";
import { latOf, lonOf, mercX, mercY, metersPerPixel } from "./geo";

export type Tier = "line" | "area" | "station";
export const TIERS: Tier[] = ["line", "area", "station"];
export const TIER_LABEL: Record<Tier, string> = { line: "Line", area: "Area", station: "Station" };

/** Area tier zoom bounds: one station and its neighbours, with the 500 m ScaleBar between about 45 and 160 px. */
export const AREA_MIN_ZOOM = 12.25;
export const AREA_MAX_ZOOM = 14;
/** The Area zoom when the viewport is unknown (and where the Station tier's dive starts from). */
export const AREA_ZOOM = 13.6;
/** The corridor runs about 320°/140°; turning the map 40° stands it upright on a portrait screen, San Francisco on top. */
export const PORTRAIT_BEARING = -40;
/** What the ScaleBar measures at each tier. */
export const SCALE_METRES = { line: 10_000, area: 500 } as const;

export function tierPath(tier: Tier, stationId?: string): string {
  if (tier === "line" || !stationId) return "/map";
  return tier === "area" ? `/map/${stationId}` : `/map/${stationId}/platforms`;
}

/** The tier a /map URL names; `isStation` rejects ids the map does not have. */
export function parseTierPath(pathname: string, isStation: (id: string) => boolean): { tier: Tier; stationId?: string } | null {
  const m = /^\/map(?:\/([a-z0-9-]+)(\/platforms)?)?\/?$/.exec(pathname);
  if (!m) return null;
  if (!m[1]) return { tier: "line" };
  if (!isStation(m[1])) return null;
  return { tier: m[2] ? "station" : "area", stationId: m[1] };
}

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface Camera {
  center: LngLat;
  zoom: number;
  bearing: number;
}

/** The width below which the sheet sits under the map (LiveMap.module.css uses the same breakpoint). */
export const WIDE = 900;

/** A phone held upright: the Line tier turns there, so the corridor stands up the screen with room either side. */
export function isPortrait(viewportWidth: number, viewportHeight: number): boolean {
  return viewportWidth < WIDE && viewportHeight > viewportWidth;
}

/**
 * The camera that fits a line into the padded viewport at a bearing. Fitting the rotated line itself (rather than
 * its bounding box, as fitBounds does) keeps the diagonal corridor as large as the screen allows.
 */
export function lineCamera(coords: LngLat[], width: number, height: number, p: Padding, bearing: number): Camera {
  const r = (bearing * Math.PI) / 180;
  const cos = Math.cos(r), sin = Math.sin(r);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [lon, lat] of coords) {
    const x = mercX(lon), y = mercY(lat);
    // World offsets appear on screen rotated by −bearing.
    const sx = x * cos + y * sin, sy = -x * sin + y * cos;
    x0 = Math.min(x0, sx), x1 = Math.max(x1, sx), y0 = Math.min(y0, sy), y1 = Math.max(y1, sy);
  }
  const w = Math.max(1, width - p.left - p.right), h = Math.max(1, height - p.top - p.bottom);
  const scale = Math.min(w / (x1 - x0), h / (y1 - y0)); // pixels per world unit
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return {
    center: [lonOf(cx * cos - cy * sin), latOf(cx * sin + cy * cos)],
    zoom: Math.log2(scale / 512),
    bearing,
  };
}

/**
 * The Area tier: centred on the station, north up, zoomed in as far as keeps both neighbouring stations (and the
 * start of their names) in the padded viewport, within the Area zoom bounds.
 */
export function areaCamera(corridor: Corridor, stationId: string, width?: number, height?: number, p?: Padding): Camera {
  const s = corridor.station(stationId);
  if (!s) throw new Error(`No station ${stationId}`);
  if (!width || !height || !p) return { center: s.at, zoom: AREA_ZOOM, bearing: 0 };
  const halfW = (width - p.left - p.right) / 2 - 40, halfH = (height - p.top - p.bottom) / 2 - 24;
  let scale = Infinity;
  for (const n of corridor.neighbours(stationId)) {
    const dx = Math.abs(mercX(n.at[0]) - mercX(s.at[0])), dy = Math.abs(mercY(n.at[1]) - mercY(s.at[1]));
    scale = Math.min(scale, halfW / dx, halfH / dy);
  }
  const zoom = Math.min(AREA_MAX_ZOOM, Math.max(AREA_MIN_ZOOM, Math.log2(scale / 512)));
  return { center: s.at, zoom, bearing: 0 };
}

/** The ScaleBar for a tier at a camera: the distance it stands for and how many pixels that spans. */
export function scaleBar(tier: Tier, camera: Pick<Camera, "center" | "zoom">): { meters: number; pixels: number } | null {
  if (tier === "station") return null;
  const meters = SCALE_METRES[tier];
  return { meters, pixels: Math.round(meters / metersPerPixel(camera.center[1], camera.zoom)) };
}
