// The traffic layers (M6), loaded only once the rider switches traffic on: a glow in the far band and the slow
// stretches themselves from the middle band in, both added just under LAYER.trafficSlot, so they sit above the roads
// and under every transit layer. Nothing is dimmed or hidden for them.
import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap, SourceSpecification } from "maplibre-gl";
import { LAYER, trafficPaint, type Theme } from "./style";
import { heatPoints, type TrafficFile } from "./traffic";

export const TRAFFIC_LAYERS = ["traffic-heat", "traffic-lines"] as const;
const SOURCE = { heat: "traffic-heat", lines: "traffic-lines" } as const;
const empty = { type: "FeatureCollection" as const, features: [] };

export const TRAFFIC_SOURCES: Record<string, SourceSpecification> = {
  [SOURCE.heat]: { type: "geojson", data: empty },
  [SOURCE.lines]: { type: "geojson", data: empty },
};

/** The two layers, bottom to top. */
export function trafficSpecs(theme: Theme): LayerSpecification[] {
  const p = trafficPaint(theme);
  return [
    { id: TRAFFIC_LAYERS[0], type: "heatmap", source: SOURCE.heat, maxzoom: 11.5, paint: p.heat },
    {
      id: TRAFFIC_LAYERS[1], type: "line", source: SOURCE.lines, minzoom: 10.6,
      layout: { "line-cap": "butt", "line-join": "round", "line-sort-key": ["get", "step"] },
      paint: p.lines,
    },
  ] as LayerSpecification[];
}

export function addTraffic(map: MapLibreMap, theme: Theme): { set(file: TrafficFile | null): void; setTheme(t: Theme): void; remove(): void } {
  for (const [id, spec] of Object.entries(TRAFFIC_SOURCES)) if (!map.getSource(id)) map.addSource(id, spec);
  for (const layer of trafficSpecs(theme)) if (!map.getLayer(layer.id)) map.addLayer(layer, LAYER.trafficSlot);
  return {
    set(file) {
      (map.getSource(SOURCE.lines) as GeoJSONSource | undefined)?.setData(file ? { type: "FeatureCollection", features: file.features } : empty);
      (map.getSource(SOURCE.heat) as GeoJSONSource | undefined)?.setData(file ? heatPoints(file) : empty);
    },
    setTheme(t) {
      for (const layer of trafficSpecs(t)) {
        if (!map.getLayer(layer.id)) continue;
        for (const [k, v] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, k as never, v as never);
      }
    },
    remove() {
      for (const id of TRAFFIC_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of Object.keys(TRAFFIC_SOURCES)) if (map.getSource(id)) map.removeSource(id);
    },
  };
}
