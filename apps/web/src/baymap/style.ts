// The new map's MapLibre style, from tokens.json in both themes: land `canvas`, water `water`, roads `map-road`,
// Caltrain `ink` on a `surface` casing, every other system in its `system-*` colour (one system on: each line its own
// colour, `["get","color"]`, on a casing of the theme's ink). Layer order is fixed (ORDER) with two empty slots kept for later packages: traffic goes
// under every transit layer, trains over everything but Caltrain's station names.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import tokens from "@caltrip/ui/tokens.json";
import { BAND } from "./camera";

export type Theme = "light" | "dark";
export const FONT = { label: ["Archivo-SemiBold"], strong: ["Archivo-Bold"] };

type PaletteKey = "canvas" | "water" | "road" | "ink" | "ink2" | "ink3" | "surface" | "bart" | "vta" | "muni" | "ferry" | "rail" | "sacrt" | "casing";
const TOKEN: Record<Exclude<PaletteKey, "casing">, string> = {
  canvas: "canvas", water: "water", road: "map-road", ink: "ink", ink2: "ink-2", ink3: "ink-3", surface: "surface",
  bart: "system-bart", vta: "system-vta", muni: "system-muni", ferry: "system-ferry", rail: "system-rail", sacrt: "system-sacrt",
};

const tokenValue = (name: string, theme: Theme): string => {
  const tok = tokens.color.tokens.find((t) => t.name === name);
  if (!tok) throw new Error(`tokens.json has no colour ${name}`);
  return typeof tok.value === "string" ? tok.value : (tok.value as Record<Theme, string>)[theme];
};

/**
 * Every colour the style uses. `casing` is the edge under each line of a system on alone: the theme's ink, dark on
 * Daylight and light on Railroad Earth, so a pale line (BART's yellow) and a dark one (ACE's purple) both read.
 */
export function palette(theme: Theme): Record<PaletteKey, string> {
  const out = {} as Record<PaletteKey, string>;
  for (const [k, name] of Object.entries(TOKEN)) out[k as PaletteKey] = tokenValue(name, theme);
  out.casing = out.ink;
  return out;
}

export const LAYER = {
  land: "land",
  water: "water",
  waterLines: "water-lines",
  roads: "roads",
  trafficSlot: "slot-traffic", // empty; M6 adds its layers before this id
  corridors: "bus-corridors",
  corridorStops: "bus-stops",
  corridorNames: "bus-corridor-names",
  systemCasing: "system-casing",
  systemLines: "system-lines",
  systemNames: "system-names",
  caltrainCasing: "caltrain-casing",
  caltrain: "caltrain",
  soloStopCasing: "solo-stop-casing", // one system on: its stations' dots on their own lines (soloStops.ts)
  soloStops: "solo-stops",
  systemStops: "system-stops",
  systemStopNames: "system-stop-names",
  stations: "stations",
  vehicleSlot: "slot-vehicles", // empty; M4 adds its layers before this id
  stationNames: "station-names", // over every system's train dots: Caltrain's names are never covered by them
} as const;

/** The train layers (trainLayers.ts adds them before `slot-vehicles`), bottom to top, and their two sources. */
export const VEHICLE_LAYER = { tails: "vehicle-tails", halos: "vehicle-halos", dots: "vehicle-dots", rings: "vehicle-rings" } as const;
export const VEHICLE_SOURCE = { marks: "vehicles", tails: "vehicle-tails" } as const;

/** Every layer id, bottom to top. */
export const ORDER: string[] = Object.values(LAYER);

const empty = { type: "FeatureCollection" as const, features: [] };
const byZoom = (z0: number, a: number | ExpressionSpecification, z1: number, b: number | ExpressionSpecification): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], z0, a, z1, b];

export interface StyleOptions {
  theme: Theme;
  /** pmtiles:// URL of the Bay archive. */
  tiles: string;
  /** Absolute glyph URL template ending in {fontstack}/{range}.pbf. */
  glyphs: string;
}

/** Another system's stop mark is an image per system and theme ("stop-bart-light"; the controller adds them), so it fades in as it arrives. */
export const STOP_ICON = "stop-";

/**
 * The stop mark's image: `surface` inside a ring of the system's colour, 12px across at `ratio` (the ring 2.2px at
 * the largest size, as the circles it replaced).
 */
export function stopIconSvg(color: string, surface: string, ratio: number): string {
  const px = 12 * ratio, r = 4.5 * ratio, w = 2.2 * ratio;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${r}" fill="${surface}" stroke="${color}" stroke-width="${w}"/></svg>`;
}

/** The short names written along the lines and under stations. */
const SYSTEM_LABEL: ExpressionSpecification = ["match", ["get", "system"], "bart", "BART", "vta", "VTA", "muni", "Muni", "ferry", "Ferry", "rail", "Rail", "sacrt", "SacRT", ""];

/** The system's colour by a feature's `system`; Caltrain is `ink`. */
const colorOfSystem = (c: Record<PaletteKey, string>): ExpressionSpecification => ["match", ["get", "system"], "bart", c.bart, "vta", c.vta, "muni", c.muni, "ferry", c.ferry, "rail", c.rail, "sacrt", c.sacrt, c.ink];

/** Start values for the marks (spec › Trains: what a mark says). */
export const MARK = {
  /** A reported dot, its `surface` edge; an estimated one has no edge, a timetable one is hollow. */
  dot: 6, dotEdge: 2.5, estimated: 4, hollowEdge: 2,
  /** Halo: dot + halo × 12 px, at 0.2. */
  haloGrow: 12, haloOpacity: 0.2,
  /** One ring: 6 to 22 px, opacity 0.9 to 0. */
  ringFrom: 6, ringTo: 22, ringOpacity: 0.9,
  /** Tail: 10 px wide, up to 55% of the system's colour at the mark. */
  tailWidth: 10, tailOpacity: 0.55,
} as const;

/**
 * The train layers' specs for a theme (sources `vehicles` and `vehicle-tails`). A mark feature has `kind: "mark"`,
 * `system`, `source`, `halo` (0–1); a ring has `kind: "ring"` and `t` (0–1); a tail piece has `o`, its opacity.
 * Caltrain's dot is its DOM chip's: its marks here draw only the halo-less tail and ring. The picked train of any
 * system is the island's badge (Badge.tsx), a DOM element the controller keeps over it: no layer here.
 */
/** Solo lines sit side by side (offset × SOLO_GAP_PX); in the near band every line also steps off Caltrain's (side × NEAR_SIDE_PX). */
export const SOLO_GAP_PX = 5;
export const NEAR_SIDE_PX = 4;
/** A solo line's width, and its casing's on each side. */
const SOLO_LINE_PX = 4, SOLO_CASING_PX = 1.5;
/**
 * A station's dot on a solo line: `surface` inside the casing's ink, a little wider than the line it sits on; a
 * place to change or a line's end (rank 0) larger. Dots on neighbouring lines, 5 px apart, touch into one bar.
 */
export const SOLO_DOT_PX = { inner: 4.5, outer: 7.5, inner0: 5.5, outer0: 9 } as const;

/**
 * The system lines' line-offset with the solo lines `parted` of the way apart (0 on the centreline, 1 side by side):
 * the controller glides it when one system is switched on alone, while the trains ride out to their lines.
 */
export function lineOffsetAt(parted: number): ExpressionSpecification {
  const soloOffset: ExpressionSpecification = ["*", ["to-number", ["get", "offset"], 0], SOLO_GAP_PX * parted];
  return ["step", ["zoom"], soloOffset, BAND.near, ["+", soloOffset, ["*", ["to-number", ["get", "side"], 0], NEAR_SIDE_PX]]];
}

export function vehiclePaint(theme: Theme): LayerSpecification[] {
  const c = palette(theme);
  // A mark's own line's colour while one system is on (trainLayers sets `color`), else its system's.
  const sys: ExpressionSpecification = ["case", ["has", "color"], ["to-color", ["get", "color"]], colorOfSystem(c)];
  const src = (k: string): ExpressionSpecification => ["==", ["get", "source"], k];
  const mark: ExpressionSpecification = ["==", ["get", "kind"], "mark"];
  const other: ExpressionSpecification = ["!=", ["get", "system"], "caltrain"];
  const arrive: ExpressionSpecification = ["interpolate", ["cubic-bezier", 0, 0, 0.2, 1], ["get", "t"], 0, MARK.ringFrom, 1, MARK.ringTo];
  return [
    {
      id: VEHICLE_LAYER.tails, type: "line", source: VEHICLE_SOURCE.tails,
      layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": sys, "line-width": MARK.tailWidth, "line-opacity": ["get", "o"], "line-offset": ["to-number", ["get", "off"], 0] },
    },
    {
      id: VEHICLE_LAYER.halos, type: "circle", source: VEHICLE_SOURCE.marks, filter: ["all", mark, other],
      paint: { "circle-radius": ["+", MARK.dot, ["*", ["get", "halo"], MARK.haloGrow]], "circle-color": sys, "circle-opacity": MARK.haloOpacity, "circle-blur": 0.15 },
    },
    {
      id: VEHICLE_LAYER.dots, type: "circle", source: VEHICLE_SOURCE.marks, filter: ["all", mark, other],
      paint: {
        "circle-radius": ["case", src("estimated"), MARK.estimated, MARK.dot],
        "circle-color": ["case", src("timetable"), c.surface, sys],
        "circle-blur": ["case", src("estimated"), 0.6, 0],
        "circle-stroke-width": ["case", src("estimated"), 0, src("timetable"), MARK.hollowEdge, MARK.dotEdge],
        "circle-stroke-color": ["case", src("timetable"), sys, c.surface],
      },
    },
    {
      id: VEHICLE_LAYER.rings, type: "circle", source: VEHICLE_SOURCE.marks, filter: ["==", ["get", "kind"], "ring"],
      paint: {
        "circle-radius": arrive, "circle-color": sys, "circle-opacity": 0,
        "circle-stroke-width": 2, "circle-stroke-color": sys, "circle-stroke-opacity": ["*", MARK.ringOpacity, ["-", 1, ["get", "t"]]],
      },
    },
  ];
}

export function buildStyle({ theme, tiles, glyphs }: StyleOptions): StyleSpecification {
  const c = palette(theme);
  const halo = { "text-halo-color": c.canvas, "text-halo-width": 1.6, "text-halo-blur": 0.4 };
  const solo: ExpressionSpecification = ["boolean", ["get", "solo"], false];
  const systemColor: ExpressionSpecification = ["match", ["get", "system"], "bart", c.bart, "vta", c.vta, "muni", c.muni, "ferry", c.ferry, "rail", c.rail, "sacrt", c.sacrt, c.ink];
  const lineOffset = lineOffsetAt(1);
  const notCaltrain: ExpressionSpecification = ["!=", ["get", "system"], "caltrain"];
  const bus: ExpressionSpecification = ["==", ["get", "kind"], "bus"];
  const slot = (id: string): LayerSpecification => ({ id, type: "background", layout: { visibility: "none" }, paint: { "background-color": c.canvas } });

  const layers: LayerSpecification[] = [
    { id: LAYER.land, type: "background", paint: { "background-color": c.canvas } },
    { id: LAYER.water, type: "fill", source: "basemap", "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.water } },
    {
      id: LAYER.waterLines, type: "line", source: "basemap", "source-layer": "water", minzoom: 11,
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": c.water, "line-width": byZoom(11, 0.8, 15, 2) },
    },
    // Highways faintly from the far band, so the Bay has its shape; every major road once zoomed in.
    {
      id: LAYER.roads, type: "line", source: "basemap", "source-layer": "roads", minzoom: 8,
      filter: ["any", ["==", ["get", "kind"], "highway"], [">=", ["zoom"], 11]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.road, "line-width": byZoom(8, ["match", ["get", "kind"], "highway", 0.8, 0.4], 15, ["match", ["get", "kind"], "highway", 3, 1.6]) },
    },
    slot(LAYER.trafficSlot),
    // Bus corridors near one station, in the near band: dashed, with their stops and names (setCorridors).
    {
      id: LAYER.corridors, type: "line", source: "corridors", minzoom: BAND.near,
      filter: ["all", bus, ["==", ["geometry-type"], "LineString"]],
      layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": c.ink3, "line-width": 2.5, "line-dasharray": [2.4, 1.6] },
    },
    {
      id: LAYER.corridorStops, type: "circle", source: "corridors", minzoom: BAND.near,
      filter: ["all", bus, ["==", ["get", "stop"], true]],
      paint: { "circle-radius": 3.5, "circle-color": c.surface, "circle-stroke-width": 2, "circle-stroke-color": c.ink3 },
    },
    {
      id: LAYER.corridorNames, type: "symbol", source: "corridors", minzoom: BAND.near,
      filter: ["all", bus, ["==", ["geometry-type"], "LineString"]],
      layout: { "symbol-placement": "line", "symbol-spacing": 280, "text-field": ["get", "label"], "text-font": FONT.strong, "text-size": 11, "text-max-angle": 28, "text-padding": 4 },
      paint: { "text-color": c.ink2, ...halo },
    },
    // Other systems' lines: one colour per system, ferries dashed; solo, each line its own colour (its system's where
    // the agency publishes none: Capitol Corridor) on a casing of the theme's ink, 1.5px a side.
    {
      id: LAYER.systemCasing, type: "line", source: "lines", filter: notCaltrain,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["case", solo, c.casing, c.canvas], "line-width": ["case", solo, SOLO_LINE_PX + 2 * SOLO_CASING_PX, 5], "line-offset": lineOffset },
    },
    {
      id: LAYER.systemLines, type: "line", source: "lines", filter: notCaltrain,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["case", ["all", solo, ["!=", ["get", "color"], ""]], ["get", "color"], systemColor],
        "line-width": ["case", solo, SOLO_LINE_PX, 3],
        "line-offset": lineOffset,
        "line-dasharray": ["case", ["==", ["get", "system"], "ferry"], ["literal", [2, 2]], ["literal", [1, 0]]],
      },
    },
    // The system's name along its lines (solo: each line's own name), in the far and middle bands.
    {
      id: LAYER.systemNames, type: "symbol", source: "lines", filter: notCaltrain, maxzoom: BAND.near,
      layout: {
        "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["case", solo, ["upcase", ["get", "name"]], SYSTEM_LABEL],
        "text-font": FONT.strong, "text-size": 11, "text-letter-spacing": 0.06, "text-max-angle": 30, "text-padding": 6,
        "text-offset": [0, -1],
      },
      paint: { "text-color": c.ink2, ...halo },
    },
    // Caltrain: the thick ink line, cased in surface so crossing lines read as passing under it.
    { id: LAYER.caltrainCasing, type: "line", source: "caltrain", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.surface, "line-width": byZoom(8, 6, 14, 9) } },
    { id: LAYER.caltrain, type: "line", source: "caltrain", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.ink, "line-width": byZoom(8, 3.5, 14, 5.5) } },
    // One system on: each of its stations is a dot on every line that stops there, drawn as a pixel of that line at the
    // line's own offset, the casing of every dot under the surface of every dot so neighbours join into one bar.
    {
      id: LAYER.soloStopCasing, type: "line", source: "solo-stops",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.casing, "line-width": ["match", ["get", "rank"], 0, SOLO_DOT_PX.outer0, SOLO_DOT_PX.outer], "line-offset": lineOffset },
    },
    {
      id: LAYER.soloStops, type: "line", source: "solo-stops",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.surface, "line-width": ["match", ["get", "rank"], 0, SOLO_DOT_PX.inner0, SOLO_DOT_PX.inner], "line-offset": lineOffset },
    },
    // Other systems' stations and their names, as many as their rank shows at this zoom (the controller pushes them,
    // labels.ts › SHOW_FROM): symbols, so each fades in over the Roll as it arrives (the map's fadeDuration).
    {
      id: LAYER.systemStops, type: "symbol", source: "stops",
      layout: {
        // A station drawn on its lines (`solo`) has no image here: its dots are the solo layers'.
        "icon-image": ["case", ["boolean", ["get", "solo"], false], "", ["concat", STOP_ICON, ["get", "system"], `-${theme}`]], "icon-allow-overlap": true, "icon-ignore-placement": true,
        "icon-size": byZoom(9.5, 0.56, 15, 1),
      },
    },
    {
      id: LAYER.systemStopNames, type: "symbol", source: "stops", filter: ["boolean", ["get", "named"], false],
      layout: {
        "text-field": ["get", "name"], "text-font": FONT.label, "text-size": 11, "text-variable-anchor": ["right", "left", "top", "bottom"],
        // Further out for a station drawn across several lines (`pad`, soloStops.ts › namePlace).
        "text-radial-offset": ["to-number", ["get", "pad"], 0.7], "text-padding": 3, "text-max-width": 8,
        // Where two names would collide, the lower rank keeps its place.
        "symbol-sort-key": ["get", "rank"],
      },
      paint: { "text-color": c.ink2, ...halo },
    },
    // Caltrain's stations: the ConnectionMark as an image per station kind (`icon`, made by the controller per theme),
    // as many as their rank shows at this zoom; names where `named`, the lower rank winning a collision.
    {
      id: LAYER.stations, type: "symbol", source: "stations",
      layout: {
        // One image per kind of station and theme ("st-x-bart-light"), made by the controller from connectionMarkSvg.
        "icon-image": ["concat", ["get", "icon"], `-${theme}`], "icon-allow-overlap": true, "icon-ignore-placement": true,
        "icon-size": byZoom(8, ["match", ["get", "rank"], 0, 0.62, 1, 0.62, 0.5], 14, ["match", ["get", "rank"], 0, 1, 1, 0.92, 0.82]),
        "symbol-sort-key": ["get", "rank"],
      },
    },
    slot(LAYER.vehicleSlot),
    {
      id: LAYER.stationNames, type: "symbol", source: "stations", filter: ["boolean", ["get", "named"], false],
      layout: {
        "text-field": ["case", ["==", ["get", "sub"], ""], ["get", "name"], ["format", ["get", "name"], {}, "\n", {}, ["get", "sub"], { "font-scale": 0.82, "text-font": ["literal", FONT.label], "text-color": c.ink3 }]],
        "text-font": ["case", [">", ["get", "rank"], 1], ["literal", FONT.label], ["literal", FONT.strong]],
        "text-size": byZoom(8, 12, 14, 14),
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": byZoom(8, 0.7, 14, 1.15),
        "text-justify": "auto",
        "text-padding": 3,
        "text-max-width": 9,
        "symbol-sort-key": ["get", "rank"],
      },
      paint: { "text-color": c.ink, ...halo },
    },
  ];
  return {
    version: 8,
    glyphs,
    sources: {
      basemap: { type: "vector", url: tiles },
      lines: { type: "geojson", data: empty },
      stops: { type: "geojson", data: empty },
      // No simplifying: each feature is a piece of line about a pixel long, which a tolerance would drop.
      "solo-stops": { type: "geojson", data: empty, tolerance: 0 },
      caltrain: { type: "geojson", data: empty },
      stations: { type: "geojson", data: empty, promoteId: "id" },
      corridors: { type: "geojson", data: empty },
    },
    layers,
  };
}

/**
 * The traffic layers' paint (M6), from the four `traffic-*` tokens. In the far band traffic is a glow drawn from
 * points along the slow roads (`heatPoints`); between zoom 10.6 and 11.5 the glow gives way to the stretches
 * themselves, each step wider than the one before (2, 3, 4.5, 4.5 px) and the closed step dashed, so a step is read
 * by width and words as well as colour.
 */
export function trafficPaint(theme: Theme) {
  const step = (n: 1 | 2 | 3 | 4) => tokenValue(`traffic-${n}`, theme);
  const byStep = (v: [string, string, string, string] | [number, number, number, number]) =>
    ["match", ["get", "step"], 1, v[0], 2, v[1], 3, v[2], v[3]] as ExpressionSpecification;
  const handOver = { from: BAND.middle, to: 11.5 };
  return {
    heat: {
      "heatmap-weight": ["to-number", ["get", "weight"], 0] as ExpressionSpecification,
      "heatmap-intensity": byZoom(7, 0.6, 11, 1.4),
      "heatmap-radius": byZoom(7, 6, 11, 16),
      "heatmap-color": [
        "interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(0,0,0,0)", 0.15, step(1), 0.45, step(2), 0.7, step(3), 1, step(4),
      ] as ExpressionSpecification,
      "heatmap-opacity": byZoom(handOver.from, 0.8, handOver.to, 0),
    },
    lines: {
      "line-color": byStep([step(1), step(2), step(3), step(4)]),
      "line-width": byStep([2, 3, 4.5, 4.5]),
      "line-dasharray": ["match", ["get", "step"], 4, ["literal", [1.5, 1]], ["literal", [1, 0]]] as ExpressionSpecification,
      "line-opacity": byZoom(handOver.from, 0, handOver.to, 1),
    },
  };
}
