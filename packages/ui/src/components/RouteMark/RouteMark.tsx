import type { CSSProperties } from "react";
import { cx } from "../../lib/format";
import s from "./RouteMark.module.css";

export type RouteMarkProps = {
  /** 0–1. Ticks up to this point fill in `ink`, the rest stay `hairline`. Animates with Glide. */
  progress?: number;
  /** Index (0–30) of the current station, drawn as a ring. */
  active?: number;
  orientation?: "horizontal" | "vertical";
  /** Announce the mark as "Caltrain line, 31 stations". Otherwise it is decorative and hidden. */
  labelled?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** Stations on the line, San Francisco to Gilroy. */
export const ROUTE_STATIONS = 31;
const TICKS = Array.from({ length: ROUTE_STATIONS }, (_, i) => i);

/** The route mark: a hairline with 31 ticks, one per station. The system's only ornament. */
export function RouteMark({ progress, active, orientation = "horizontal", labelled = false, className, style }: RouteMarkProps) {
  const p = progress === undefined ? undefined : Math.min(1, Math.max(0, progress));
  const a = active === undefined ? undefined : Math.min(ROUTE_STATIONS - 1, Math.max(0, Math.round(active)));
  const vars = { ...style, "--ct-rm-p": p ?? 0, "--ct-rm-a": a ?? 0 } as CSSProperties;
  const ticks = (layer: string) => (
    <span className={cx(s.layer, layer)}>
      <span className={s.line} />
      {TICKS.map((i) => <span key={i} className={cx(s.tick, (i === 0 || i === ROUTE_STATIONS - 1) && s.end)} />)}
    </span>
  );
  return (
    <span
      className={cx(s.root, s[orientation], p !== undefined && s.progressed, className)}
      style={vars}
      {...(labelled ? { role: "img", "aria-label": `Caltrain line, ${ROUTE_STATIONS} stations` } : { "aria-hidden": true })}
    >
      {ticks(s.base)}
      {p !== undefined ? ticks(s.fill) : null}
      {a !== undefined ? <span className={s.ring} /> : null}
    </span>
  );
}
