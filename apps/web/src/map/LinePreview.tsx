// The map's first paint, before MapLibre arrives (and all there is with JavaScript off): the line, its stations and
// the trains as SVG, in the Line tier's projection. It fills the same padded frame the map's camera fits the line
// into, so when the map fades in on top, the line lands where it already was.
import type { Corridor } from "./corridor";
import { mercX, mercY, pointAt } from "./geo";
import { chipService, type LngLat, type MapVehicle } from "./model";
import s from "./LiveMap.module.css";

const SCALE = 100_000;

function projector(bearing: number) {
  const r = (bearing * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  return ([lon, lat]: LngLat): [number, number] => {
    const x = mercX(lon), y = mercY(lat);
    return [(x * cos + y * sin) * SCALE, (-x * sin + y * cos) * SCALE];
  };
}

export function LinePreview({ corridor, bearing, trains, focus, className }: { corridor: Corridor; bearing: number; trains: MapVehicle[]; focus?: string; className?: string }) {
  const project = projector(bearing);
  const line = corridor.line.coords.map(project);
  // Frame the whole line, or a station and its surroundings at the Area tier.
  const f = focus ? corridor.station(focus) : undefined;
  const frame = f ? [project([f.at[0] - 0.02, f.at[1] - 0.016]), project([f.at[0] + 0.02, f.at[1] + 0.016])] : line;
  const xs = frame.map((p) => p[0]), ys = frame.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const d = line.map((p, i) => `${i ? "L" : "M"}${(p[0] - x0).toFixed(2)} ${(p[1] - y0).toFixed(2)}`).join("");
  const dot = (at: LngLat) => {
    const [x, y] = project(at);
    return `M${(x - x0).toFixed(2)} ${(y - y0).toFixed(2)}h0`;
  };
  return (
    <svg className={className} viewBox={`0 0 ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <path d={d} className={s.previewCasing} />
      <path d={d} className={s.previewLine} />
      {/* Dots drawn as the map draws them: stations hollow (an ink ring around a surface centre), trains ringed in surface. */}
      {corridor.stations.map((st) => {
        const size = st.id === focus ? s.previewFocus : st.express ? s.previewExpress : s.previewStation;
        return (
          <g key={st.id} className={size}>
            <path d={dot(st.at)} className={s.previewRing} />
            <path d={dot(st.at)} className={s.previewHole} />
          </g>
        );
      })}
      {trains.map((t) => {
        // Where the map will draw it: on the line, at its distance along it.
        const at = pointAt(corridor.line, corridor.measureOf(t)).at;
        return (
          <g key={t.train}>
            <path d={dot(at)} className={s.previewTrainRing} />
            <path d={dot(at)} className={`${s.previewTrain} ${s[`preview_${chipService(t.service)}`]}`} />
          </g>
        );
      })}
    </svg>
  );
}
