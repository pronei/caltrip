import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import tokens from "@caltrip/ui/tokens.json";
import { describe, expect, it } from "vitest";
import { AGENCY_COLORS, buildStyle, palette } from "./style";

const token = (name: string, theme: "light" | "dark") => {
  const v = tokens.color.tokens.find((t) => t.name === name)!.value;
  return typeof v === "string" ? v : (v as Record<string, string>)[theme];
};

describe("map style", () => {
  for (const theme of ["light", "dark"] as const) {
    const style = buildStyle({ theme, tiles: "pmtiles://http://localhost/map/dev.pmtiles", glyphs: "http://localhost/map/fonts/{fontstack}/{range}.pbf" });

    it(`is a valid MapLibre style (${theme})`, () => {
      expect(validateStyleMin(style)).toEqual([]);
    });

    it(`takes land, water, roads and the line from tokens.json (${theme})`, () => {
      const paint = (id: string) => style.layers.find((l) => l.id === id)?.paint as Record<string, unknown>;
      expect(paint("land")["background-color"]).toBe(token("canvas", theme));
      expect(paint("water")["fill-color"]).toBe(token("water", theme));
      expect(paint("roads")["line-color"]).toBe(token("map-road", theme));
      expect(paint("line")["line-color"]).toBe(token("ink", theme));
    });

    it(`draws only land and water at the Line tier: roads and creeks start at zoom 11 (${theme})`, () => {
      for (const id of ["roads", "water-lines"]) expect(style.layers.find((l) => l.id === id)?.minzoom).toBe(11);
    });

    it(`dashes bus corridors and shared-track rail at 2.5 px; light rail stays solid (${theme})`, () => {
      const dashedLayer = style.layers.find((l) => l.id === "connections-dashed") as { paint: Record<string, unknown>; filter: unknown };
      expect(dashedLayer.paint["line-width"]).toBe(2.5);
      expect(dashedLayer.paint["line-dasharray"]).toBeDefined();
      expect(JSON.stringify(style.layers.find((l) => l.id === "connections")!)).toContain('"!"');
    });

    it(`names stations only where they are \`named\` (the Line tier's short list) (${theme})`, () => {
      expect(JSON.stringify((style.layers.find((l) => l.id === "station-labels") as { filter?: unknown }).filter)).toContain("named");
    });

    it(`uses no colour outside tokens.json and the four agency colours (${theme})`, () => {
      const allowed = new Set([...Object.values(palette(theme)), ...Object.values(AGENCY_COLORS)].map((c) => c.toLowerCase()));
      const colours = JSON.stringify(style.layers).match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      for (const c of colours) expect(allowed.has(c.toLowerCase()), c).toBe(true);
    });
  }
});
