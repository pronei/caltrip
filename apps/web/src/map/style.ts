// The live map's MapLibre style, generated from tokens.json: land is `canvas`, water is `water`, roads are `map-road`,
// the Caltrain line is `ink`. Agency colours below are map-only: they draw other agencies' lines and are not part
// of the Caltrip palette, so they stay out of tokens.json. Lines are graphics (3:1 against land in both themes);
// their labels are set in `ink-2`, so a word always travels with the colour.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import tokens from "@caltrip/ui/tokens.json";

export type Theme = "light" | "dark";

/** Connecting services, by mode. ACE, Capitol Corridor, Amtrak and BART share the rail colour; Muni Metro the light rail one. */
export const AGENCY_COLORS = {
  lightrail: "#2F8F4E", // VTA light rail
  bus: "#B36B00", // VTA and other buses
  rail: "#6E5BB7", // ACE / Capitol Corridor / Amtrak
  hwy17: "#2F6DB5", // Highway 17 Express
} as const;

export const FONT = { label: ["Archivo-SemiBold"], strong: ["Archivo-Bold"] };
/** How far station names sit from their dot, in ems. */
export const LABEL_OFFSET_EM = 0.75;

export const LAYER = {
  stations: "stations",
  stationLabels: "station-labels",
  trains: "trains",
} as const;

const NAMES = ["canvas", "surface", "ink", "ink-2", "ink-3", "water", "map-road", "signal", "limited-ink"] as const;
export type Palette = Record<(typeof NAMES)[number], string>;

export function palette(theme: Theme): Palette {
  const out = {} as Palette;
  for (const name of NAMES) {
    const tok = tokens.color.tokens.find((t) => t.name === name);
    if (!tok) throw new Error(`tokens.json has no colour ${name}`);
    out[name] = typeof tok.value === "string" ? tok.value : (tok.value as Record<Theme, string>)[theme];
  }
  return out;
}

const empty = { type: "FeatureCollection" as const, features: [] };
/** A value that grows with zoom. Zoom curves must be the outermost expression, so per-feature values go inside the stops. */
const byZoom = (z0: number, at0: number | ExpressionSpecification, z1: number, at1: number | ExpressionSpecification): ExpressionSpecification =>
  ["interpolate", ["linear"], ["zoom"], z0, at0, z1, at1];

/** The TrainMarker's dot colour by service: `signal` / `limited-ink` / `ink-2`. */
export function markerColor(c: Palette, service: "express" | "limited" | "local"): string {
  return service === "express" ? c.signal : service === "limited" ? c["limited-ink"] : c["ink-2"];
}

export interface StyleOptions {
  theme: Theme;
  /** pmtiles:// URL of the corridor archive. */
  tiles: string;
  /** Absolute glyph URL template ending in {fontstack}/{range}.pbf. */
  glyphs: string;
}

const isLine: ExpressionSpecification = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const dashed: ExpressionSpecification = ["boolean", ["get", "dashed"], false];
const agencyColor: ExpressionSpecification = ["match", ["get", "kind"], "lightrail", AGENCY_COLORS.lightrail, "rail", AGENCY_COLORS.rail, AGENCY_COLORS.bus];

export function buildStyle({ theme, tiles, glyphs }: StyleOptions): StyleSpecification {
  const c = palette(theme);
  const halo = { "text-halo-color": c.canvas, "text-halo-width": 1.6, "text-halo-blur": 0.4 };
  const layers: LayerSpecification[] = [
    { id: "land", type: "background", paint: { "background-color": c.canvas } },
    { id: "water", type: "fill", source: "basemap", "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.water } },
    // Rivers and creeks as lines, and roads as hairlines, only once the camera is down at the Area tier.
    {
      id: "water-lines", type: "line", source: "basemap", "source-layer": "water", minzoom: 11,
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": c.water, "line-width": byZoom(11, 0.8, 15, 2) },
    },
    {
      id: "roads", type: "line", source: "basemap", "source-layer": "roads", minzoom: 11,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c["map-road"],
        "line-width": byZoom(11, ["match", ["get", "kind"], "highway", 1, 0.6], 15, ["match", ["get", "kind"], "highway", 3, 1.6]),
      },
    },
    // Connecting services at the Area tier, under the Caltrain line (tools/map/lib/area.mjs decides what is drawn):
    // light rail solid; bus corridors, and rail that shares the Caltrain tracks, dashed at 2.5 px.
    {
      id: "connections", type: "line", source: "connections", filter: ["all", isLine, ["!", dashed]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": agencyColor, "line-width": 3 },
    },
    {
      id: "connections-dashed", type: "line", source: "connections", filter: ["all", isLine, dashed],
      layout: { "line-cap": "butt", "line-join": "round" },
      // Rail on the Caltrain tracks runs just beside the Caltrain line, so it shows instead of hiding under it.
      paint: { "line-color": agencyColor, "line-width": 2.5, "line-dasharray": [2.4, 1.6], "line-offset": ["case", ["==", ["get", "kind"], "rail"], 6, 0] },
    },
    {
      id: "connection-labels", type: "symbol", source: "connections", filter: isLine,
      layout: {
        "symbol-placement": "line", "symbol-spacing": 280, "text-field": ["get", "label"], "text-font": FONT.strong,
        "text-size": 11, "text-letter-spacing": 0.02, "text-max-angle": 28, "text-padding": 4,
        "symbol-sort-key": ["match", ["get", "kind"], "bus", 2, 1],
      },
      paint: { "text-color": c["ink-2"], ...halo },
    },
    {
      id: "connection-stops", type: "circle", source: "connections", filter: ["==", ["get", "stop"], true],
      paint: {
        "circle-radius": 3.5, "circle-color": c.surface, "circle-stroke-width": 2,
        "circle-stroke-color": agencyColor,
      },
    },
    // The Caltrain line, cased in canvas so crossing lines read as passing under it.
    { id: "line-casing", type: "line", source: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.canvas, "line-width": byZoom(8, 5, 13, 9) } },
    { id: "line", type: "line", source: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.ink, "line-width": byZoom(8, 2.5, 13, 5) } },
    // Stations: Express stops are the big dots; the focused station at the Area tier is bigger still.
    {
      id: LAYER.stations, type: "circle", source: "stations",
      paint: {
        "circle-color": c.surface,
        "circle-stroke-color": c.ink,
        "circle-radius": byZoom(8, ["case", ["get", "focused"], 6, ["get", "express"], 4.5, 2.4], 13, ["case", ["get", "focused"], 9, ["get", "express"], 7, 5]),
        "circle-stroke-width": byZoom(8, ["case", ["get", "focused"], 3, ["get", "express"], 2, 1.4], 13, ["case", ["get", "focused"], 3, ["get", "express"], 2.5, 2]),
      },
    },
    {
      id: LAYER.stationLabels, type: "symbol", source: "stations",
      // The controller decides which stations are named at each tier (controller.ts, LINE_NAMES).
      filter: ["boolean", ["get", "named"], true],
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["case", ["get", "focused"], ["literal", FONT.strong], ["literal", FONT.label]],
        "text-size": byZoom(8, ["case", ["get", "focused"], 13, 11], 13, ["case", ["get", "focused"], 15, 13]),
        // GeoJSON properties reach the style through vector tiles, which flatten arrays to strings; so each station
        // carries only its anchor, and the offset is radial, away from the dot in the anchor's direction.
        "text-anchor": ["get", "anchor"],
        "text-radial-offset": LABEL_OFFSET_EM,
        "text-padding": 3,
        "text-max-width": 9,
        "symbol-sort-key": ["get", "rank"],
      },
      // Station names show where they fit: a train's chip takes priority, and the name under it steps aside.
      paint: { "text-color": ["case", ["get", "focused"], c.ink, c["ink-2"]], "text-opacity": ["case", ["boolean", ["feature-state", "covered"], false], 0, 1], ...halo },
    },
    // Trains: the TrainMarker, drawn by the map on request (controller.ts) and turned to the way each train runs.
    {
      id: LAYER.trains, type: "symbol", source: "trains",
      layout: {
        "icon-image": ["concat", "ct-train-", ["get", "service"], `-${theme}`],
        "icon-rotate": ["get", "bearing"], "icon-rotation-alignment": "map",
        "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": byZoom(8, 0.85, 13, 1),
      },
    },
  ];
  return {
    version: 8,
    glyphs,
    sources: {
      basemap: { type: "vector", url: tiles },
      line: { type: "geojson", data: empty },
      stations: { type: "geojson", data: empty, promoteId: "id" },
      trains: { type: "geojson", data: empty },
      connections: { type: "geojson", data: empty },
    },
    layers,
  };
}
