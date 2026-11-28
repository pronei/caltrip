// The map's first paint, before MapLibre arrives (and all there is without script, WebGL or tiles): the lines of
// every system that is on at first, Caltrain on top, its 30 stations and its trains, as SVG in the Bay framing's
// projection. It fits the points Bay frames (camera.ts `bayPoints`, the ring of the Bay for the systems on) into the
// same padded frame the camera fits them into, so when the map fades in over it the lines land where they already were.
import type { SystemId } from "@caltrip/data/network";
import type { Corridor } from "../map/corridor";
import { mercX, mercY, pointAt } from "../map/geo";
import { chipService, type LngLat, type MapVehicle } from "../map/model";
import { AREA_METRES } from "./camera";
import s from "./BayMap.module.css";

const SCALE = 100_000;

function projector(bearing: number) {
  const r = (bearing * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  return ([lon, lat]: LngLat): [number, number] => {
    const x = mercX(lon), y = mercY(lat);
    return [(x * cos + y * sin) * SCALE, (-x * sin + y * cos) * SCALE];
  };
}

export function Preview({ corridor, lines, frame: bay, bearing, trains, focus, className }: {
  corridor: Corridor;
  lines: { system: SystemId; d: LngLat[] }[];
  /** What Bay frames (camera.ts `bayPoints`); without it, San Francisco to San Jose Diridon. */
  frame?: LngLat[];
  bearing: number;
  trains: MapVehicle[];
  /** A station: frame about 1.5 km round it (the Area), instead of San Francisco to San Jose Diridon. */
  focus?: string;
  className?: string;
}) {
  const project = projector(bearing);
  const f = focus ? corridor.station(focus) : undefined;
  const end = corridor.stations.findIndex((st) => st.id === "san-jose-diridon");
  let frame: [number, number][];
  if (f) {
    const dLat = AREA_METRES / 111_195, dLon = dLat / Math.cos((f.at[1] * Math.PI) / 180);
    frame = [[f.at[0] - dLon, f.at[1] - dLat], [f.at[0] + dLon, f.at[1] + dLat], [f.at[0] - dLon, f.at[1] + dLat], [f.at[0] + dLon, f.at[1] - dLat]].map((p) => project(p as LngLat));
  } else frame = (bay?.length ? bay : corridor.stations.slice(0, end + 1).map((st) => st.at)).map((p) => project(p));
  const xs = frame.map((p) => p[0]), ys = frame.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const path = (pts: LngLat[]) => pts.map((p, i) => {
    const [x, y] = project(p);
    return `${i ? "L" : "M"}${(x - x0).toFixed(1)} ${(y - y0).toFixed(1)}`;
  }).join("");
  const dot = (at: LngLat) => {
    const [x, y] = project(at);
    return `M${(x - x0).toFixed(1)} ${(y - y0).toFixed(1)}h0`;
  };
  const caltrain = path(corridor.line.coords);
  return (
    <svg className={className} viewBox={`0 0 ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`} preserveAspectRatio="xMidYMid meet" role="img" focusable="false">
      <title>Caltrain, BART, VTA light rail and Muni Metro lines{f ? ` round ${f.name}` : " round the Bay"}</title>
      {lines.map((l, i) => <path key={i} data-system={l.system} d={path(l.d)} className={`${s.previewLine} ${s[`preview_${l.system}`] ?? ""}`} />)}
      <path d={caltrain} className={s.previewCasing} />
      <path d={caltrain} data-system="caltrain" className={s.previewCaltrain} />
      {corridor.stations.map((st) => (
        <g key={st.id} data-station={st.id} className={st.id === focus ? s.previewFocus : st.express ? s.previewExpress : s.previewStation}>
          <path d={dot(st.at)} className={s.previewRing} />
          <path d={dot(st.at)} className={s.previewHole} />
        </g>
      ))}
      {trains.map((t) => {
        const at = pointAt(corridor.line, corridor.measureOf(t)).at;
        return (
          <g key={t.train} data-train={t.train}>
            <path d={dot(at)} className={s.previewTrainRing} />
            <path d={dot(at)} className={`${s.previewTrain} ${s[`preview_${chipService(t.service)}`]}`} />
          </g>
        );
      })}
    </svg>
  );
}
