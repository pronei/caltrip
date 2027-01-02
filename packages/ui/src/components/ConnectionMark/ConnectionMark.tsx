import { cx } from "../../lib/format";
import s from "./ConnectionMark.module.css";

/** The transit systems the map draws: the Bay's six, then Sacramento's. Caltrain is `ink`; the rest have a `system-*` colour each. */
export type SystemKey = "caltrain" | "bart" | "vta" | "muni" | "ferry" | "rail" | "sacrt";

export type ConnectionMarkProps = {
  /** The other rail and ferry systems a rider can change to here, in the order to draw them (clockwise from 12). */
  systems?: SystemKey[];
  /** An Express stop: the inner mark is larger and its ring heavier. */
  express?: boolean;
  /** Pixels across; default 28. */
  size?: number;
  /** Hidden text, for a mark that stands alone ("Millbrae, connects to BART"). Leave it out beside the name. */
  label?: string;
  className?: string;
};

const C = 14; // centre of the 28-unit drawing
const R = 10.6; // the arcs' radius
const GAP = 16; // degrees between two arcs
const ARC_W = 3.4;
const INNER = { plain: { r: 4.7, w: 2.4 }, express: { r: 6.2, w: 3.4 } };

/** One arc per system: a full circle for one, otherwise paths with a 16° gap between them, the first just after 12. */
export function connectionArcs(systems: SystemKey[]): { system: SystemKey; circle: boolean; d: string }[] {
  const n = systems.length;
  const pt = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`;
  };
  return systems.map((system, i) => {
    if (n === 1) return { system, circle: true, d: "" };
    const a0 = (360 / n) * i + GAP / 2 - 90;
    const a1 = (360 / n) * (i + 1) - GAP / 2 - 90;
    return { system, circle: false, d: `M${pt(a0)}A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1)}` };
  });
}

/**
 * A station's mark: a white mark with an ink ring, and round it one arc per connecting rail or ferry system in that
 * system's colour. The systems are always named beside it (or in `label`), so the colours never speak alone.
 */
export function ConnectionMark({ systems = [], express = false, size = 28, label, className }: ConnectionMarkProps) {
  const inner = express ? INNER.express : INNER.plain;
  return (
    <span className={cx(s.root, className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" focusable="false">
        {systems.length ? <circle cx={C} cy={C} r={13.4} className={s.ground} /> : null}
        {connectionArcs(systems).map((a) =>
          a.circle ? (
            <circle key={a.system} data-arc={a.system} cx={C} cy={C} r={R} fill="none" strokeWidth={ARC_W} className={s[a.system]} />
          ) : (
            <path key={a.system} data-arc={a.system} d={a.d} fill="none" strokeWidth={ARC_W} className={s[a.system]} />
          ),
        )}
        <circle data-inner="" cx={C} cy={C} r={inner.r} strokeWidth={inner.w} className={s.inner} />
      </svg>
      {label ? <span className="ct-sr">{label}</span> : null}
    </span>
  );
}

/** The same drawing as SVG markup with its colours given outright, for a map to turn into an image. */
export function connectionMarkSvg(
  systems: SystemKey[],
  colors: Record<SystemKey | "surface" | "ink", string>,
  opts: { express?: boolean; size?: number } = {},
): string {
  const size = opts.size ?? 28;
  const inner = opts.express ? INNER.express : INNER.plain;
  const arcs = connectionArcs(systems)
    .map((a) =>
      a.circle
        ? `<circle data-arc="${a.system}" cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${colors[a.system]}" stroke-width="${ARC_W}"/>`
        : `<path data-arc="${a.system}" d="${a.d}" fill="none" stroke="${colors[a.system]}" stroke-width="${ARC_W}"/>`,
    )
    .join("");
  const ground = systems.length ? `<circle cx="${C}" cy="${C}" r="13.4" fill="${colors.surface}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28">${ground}${arcs}<circle cx="${C}" cy="${C}" r="${inner.r}" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="${inner.w}"/></svg>`;
}
