import { Color, createExpression, latest, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import tokens from "@caltrip/ui/tokens.json";
import { describe, expect, it } from "vitest";
import { BAND } from "./camera";
import { buildStyle, LAYER, ORDER, palette, trafficPaint, VEHICLE_LAYER, VEHICLE_SOURCE, vehiclePaint } from "./style";
import { TRAFFIC_LAYERS, TRAFFIC_SOURCES, trafficSpecs } from "./trafficLayers";

const token = (name: string, theme: "light" | "dark") => {
  const v = tokens.color.tokens.find((t) => t.name === name)!.value;
  return typeof v === "string" ? v : (v as Record<string, string>)[theme];
};
/** WCAG contrast of two "#rrggbb" colours. */
const contrast = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const TRANSIT = [LAYER.corridors, LAYER.corridorStops, LAYER.systemCasing, LAYER.systemLines, LAYER.caltrainCasing, LAYER.caltrain, LAYER.systemStops, LAYER.stations];

describe("the new map's style", () => {
  for (const theme of ["light", "dark"] as const) {
    const style = buildStyle({ theme, tiles: "pmtiles://http://localhost/map/dev.pmtiles", glyphs: "http://localhost/map/fonts/{fontstack}/{range}.pbf" });
    const ids = style.layers.map((l) => l.id);
    const layer = (id: string) => style.layers.find((l) => l.id === id) as unknown as { minzoom?: number; maxzoom?: number; paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown };

    it(`is a valid MapLibre style (${theme})`, () => {
      expect(validateStyleMin(style)).toEqual([]);
    });
    it(`has exactly the layers of ORDER, in its order (${theme})`, () => {
      expect(ids).toEqual(ORDER);
    });
    it(`keeps a place for traffic above the roads and under every transit layer, and one for trains under Caltrain's names alone (${theme})`, () => {
      const slot = ids.indexOf(LAYER.trafficSlot);
      expect(slot).toBeGreaterThan(ids.indexOf(LAYER.roads));
      for (const id of TRANSIT) expect(ids.indexOf(id)).toBeGreaterThan(slot);
      // Another system's dot never covers a Caltrain station's name ("Mountain V", 2026-12-26).
      expect(ids.slice(-2)).toEqual([LAYER.vehicleSlot, LAYER.stationNames]);
    });
    it(`draws other systems' stops and names at every zoom the controller pushes them, as symbols that fade in (${theme})`, () => {
      // What shows is by rank (labels.ts › SHOW_FROM), pushed as features: no layer of the stops waits on a zoom.
      for (const id of [LAYER.systemStops, LAYER.systemStopNames, LAYER.stations, LAYER.stationNames]) {
        expect(layer(id).minzoom, id).toBeUndefined();
        expect((style.layers.find((l) => l.id === id) as { type: string }).type, id).toBe("symbol");
      }
      expect(JSON.stringify(layer(LAYER.systemStops).layout?.["icon-image"])).toContain(`-${theme}`);
      expect(JSON.stringify(layer(LAYER.systemStopNames).filter)).toContain("named");
      expect(JSON.stringify(layer(LAYER.systemStopNames).layout?.["symbol-sort-key"])).toContain("rank");
    });
    it(`names systems along their lines in the far and middle bands only (${theme})`, () => {
      expect(layer(LAYER.systemNames).maxzoom).toBe(BAND.near);
      expect(layer(LAYER.systemNames).layout?.["symbol-placement"]).toBe("line");
    });
    it(`takes land, water, roads and Caltrain from tokens.json (${theme})`, () => {
      expect(layer(LAYER.land).paint?.["background-color"]).toBe(token("canvas", theme));
      expect(layer(LAYER.water).paint?.["fill-color"]).toBe(token("water", theme));
      expect(layer(LAYER.roads).paint?.["line-color"]).toBe(token("map-road", theme));
      expect(layer(LAYER.caltrain).paint?.["line-color"]).toBe(token("ink", theme));
      expect(layer(LAYER.caltrainCasing).paint?.["line-color"]).toBe(token("surface", theme));
      expect(palette(theme).bart).toBe(token("system-bart", theme));
    });
    it(`dashes ferries, and lets a solo line take its own colour (${theme})`, () => {
      const lines = JSON.stringify(layer(LAYER.systemLines));
      expect(lines).toContain('["get","color"]');
      expect(JSON.stringify(style.layers.find((l) => l.id === LAYER.systemLines + "-ferry") ?? layer(LAYER.systemLines))).toContain("line-dasharray");
    });
    it(`draws a solo line with no colour of its own in its system's, and several systems each in theirs (${theme})`, () => {
      const e = createExpression(layer(LAYER.systemLines).paint?.["line-color"], latest.paint_line["line-color"] as never);
      if (e.result !== "success") throw new Error(JSON.stringify(e.value));
      // The evaluator hands back a literal or a `get` as written: read either as a colour (an empty one is none).
      const colour = (v: unknown) => String(v instanceof Color ? v : Color.parse(String(v)));
      const drawn = (properties: Record<string, unknown>) => colour(e.value.evaluate({ zoom: 10 }, { type: 2, properties } as never));
      const rail = colour(palette(theme).rail);
      expect(drawn({ system: "rail", solo: true, color: "#77297d" })).toBe(colour("#77297d"));
      expect(drawn({ system: "rail", solo: true, color: "" })).toBe(rail);
      expect(drawn({ system: "rail", solo: false, color: "" })).toBe(rail);
    });
    it(`cases each solo line 1.5px a side in ink, whole, and leaves several systems' casing in the canvas (${theme})`, () => {
      const paint = layer(LAYER.systemCasing).paint!;
      const evaluate = (prop: "line-color" | "line-width", properties: Record<string, unknown>) => {
        const e = createExpression(paint[prop], latest.paint_line[prop] as never);
        if (e.result !== "success") throw new Error(JSON.stringify(e.value));
        return e.value.evaluate({ zoom: 10 }, { type: 2, properties } as never);
      };
      const colour = (v: unknown) => String(v instanceof Color ? v : Color.parse(String(v)));
      const lineWidth = (properties: Record<string, unknown>) => {
        const e = createExpression(layer(LAYER.systemLines).paint?.["line-width"], latest.paint_line["line-width"] as never);
        if (e.result !== "success") throw new Error(JSON.stringify(e.value));
        return e.value.evaluate({ zoom: 10 }, { type: 2, properties } as never) as number;
      };
      const soloLine = { system: "bart", solo: true, color: "#ffff33" }, several = { system: "bart", solo: false, color: "" };
      expect(colour(evaluate("line-color", soloLine))).toBe(colour(token("ink", theme)));
      expect(evaluate("line-width", soloLine)).toBe(lineWidth(soloLine) + 2 * 1.5);
      expect(colour(evaluate("line-color", several))).toBe(colour(token("canvas", theme)));
      expect(evaluate("line-width", several)).toBe(5);
      // Nothing thins the casing below the ink it is meant to be.
      expect(paint["line-opacity"] ?? 1).toBe(1);
    });
    it(`names stations only where they are \`named\`, with a sort key from rank (${theme})`, () => {
      expect(JSON.stringify(layer(LAYER.stationNames).filter)).toContain("named");
      expect(JSON.stringify(layer(LAYER.stationNames).layout?.["symbol-sort-key"])).toContain("rank");
      expect(layer(LAYER.stationNames).layout?.["text-variable-anchor"]).toEqual(["left", "right", "top", "bottom"]);
    });
    it(`with the train layers added before the slot it still validates, and only the station names are over them (${theme})`, () => {
      const layers = [...style.layers];
      layers.splice(ids.indexOf(LAYER.vehicleSlot), 0, ...vehiclePaint(theme));
      const withTrains = { ...style, layers, sources: { ...style.sources, [VEHICLE_SOURCE.marks]: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } }, [VEHICLE_SOURCE.tails]: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } } } };
      expect(validateStyleMin(withTrains)).toEqual([]);
      const trains = Object.values(VEHICLE_LAYER);
      expect(withTrains.layers.map((l) => l.id).slice(-trains.length - 2)).toEqual([...trains, LAYER.vehicleSlot, LAYER.stationNames]);
      const allowed = new Set(Object.values(palette(theme)).map((c) => c.toLowerCase()));
      for (const c of JSON.stringify(vehiclePaint(theme)).match(/#[0-9a-fA-F]{6}\b/g) ?? []) expect(allowed.has(c.toLowerCase()), c).toBe(true);
    });
    it(`uses no colour outside the palette or a line's own (${theme})`, () => {
      const allowed = new Set(Object.values(palette(theme)).map((c) => c.toLowerCase()));
      const colours = JSON.stringify(style.layers).match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      expect(colours.length).toBeGreaterThan(5);
      for (const c of colours) expect(allowed.has(c.toLowerCase()), c).toBe(true);
    });
  }
});

describe("one system's lines", () => {
  it("a solo line's casing is the theme's ink on both themes and holds 3:1 on land and water", () => {
    for (const theme of ["light", "dark"] as const) {
      const p = palette(theme);
      expect(p.casing).toBe(p.ink);
      expect(contrast(p.casing, p.canvas)).toBeGreaterThanOrEqual(3);
      expect(contrast(p.casing, p.water)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("the traffic layers", () => {
  for (const theme of ["light", "dark"] as const) {
    const style = buildStyle({ theme, tiles: "pmtiles://http://localhost/map/dev.pmtiles", glyphs: "http://localhost/map/fonts/{fontstack}/{range}.pbf" });
    const specs = trafficSpecs(theme);
    const at = style.layers.findIndex((l) => l.id === LAYER.trafficSlot);
    const withTraffic = { ...style, sources: { ...style.sources, ...TRAFFIC_SOURCES }, layers: [...style.layers.slice(0, at), ...specs, ...style.layers.slice(at)] };
    const ids = withTraffic.layers.map((l) => l.id);

    it(`validate, and sit after the roads and under every transit layer (${theme})`, () => {
      expect(validateStyleMin(withTraffic)).toEqual([]);
      expect(specs.map((l) => l.id)).toEqual([...TRAFFIC_LAYERS]);
      for (const id of TRAFFIC_LAYERS) {
        expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf(LAYER.roads));
        for (const t of TRANSIT) expect(ids.indexOf(id)).toBeLessThan(ids.indexOf(t));
      }
    });
    it(`colour the steps from tokens.json, wider as they slow, the closed step dashed (${theme})`, () => {
      const p = trafficPaint(theme);
      const lines = JSON.stringify(p.lines);
      for (const n of [1, 2, 3, 4]) expect(lines).toContain(token(`traffic-${n}`, theme));
      expect(lines).toContain("line-dasharray");
      expect(JSON.stringify(p.lines["line-width"])).toMatch(/2.*3.*4\.5.*4\.5/);
    });
    it(`hand the glow to the lines between zoom 10.6 and 11.5 (${theme})`, () => {
      const p = trafficPaint(theme);
      expect(JSON.stringify(p.heat["heatmap-opacity"])).toMatch(/10\.6.*11\.5/);
      expect(JSON.stringify(p.lines["line-opacity"])).toMatch(/10\.6.*11\.5/);
    });
  }
});
