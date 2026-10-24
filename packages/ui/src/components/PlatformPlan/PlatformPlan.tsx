import { useId } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { cx } from "../../lib/format";
import s from "./PlatformPlan.module.css";

export type PlatformPlanPlatform = {
  /** The platform sits after this track (0 = above track 1). Between two tracks it is an island; at either edge, a side platform. */
  after: number;
  label?: string;
};
export type PlatformPlanTrain = {
  number: string | number;
  service: Service;
  track: number;
  status: "boarding" | "arriving" | "departed";
};
export type PlatformPlanLandmark = {
  label: string;
  /** Above the tracks or below them. */
  side: "top" | "bottom";
  /** Position along the platform, 0 = south (left) to 1 = north (right). */
  at: number;
};
export type PlatformPlanProps = {
  /** Station name, used in the accessible description. */
  station: string;
  /** Number of tracks, drawn as rows numbered from the top. */
  tracks: number;
  platforms: PlatformPlanPlatform[];
  trains?: PlatformPlanTrain[];
  /** Indexes into `platforms` that are closed: drawn hatched and described as closed. */
  closed?: number[];
  /** Depot, plaza, VTA stop and the like, labelled above or below the plan. */
  landmarks?: PlatformPlanLandmark[];
  /** Pedestrian tunnel under the tracks at this position (0–1), with ramp dots on each platform it reaches. */
  tunnelAt?: number;
  className?: string;
};

const W = 358;
const X0 = 26;
const X1 = W - 8;
const SERVICE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };
const STATUS_X = { departed: 0.08, boarding: 0.45, arriving: 0.72 };

function describe(p: PlatformPlanProps): string {
  const { station, tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt } = p;
  const parts = [`Schematic plan of ${station}: ${tracks} tracks, numbered from the top, north to the right.`];
  platforms.forEach((pl, i) => {
    const island = pl.after > 0 && pl.after < tracks;
    const where = island ? `Island platform between tracks ${pl.after} and ${pl.after + 1}` : `Side platform beside track ${pl.after === 0 ? 1 : tracks}`;
    parts.push(`${where}${pl.label ? ` (${pl.label})` : ""}${closed.includes(i) ? ", closed" : ""}.`);
  });
  if (tunnelAt !== undefined) parts.push("A pedestrian tunnel under the tracks joins the platforms, with ramps.");
  for (const t of trains) parts.push(`${SERVICE[t.service]} train ${t.number} ${t.status} on track ${t.track}.`);
  for (const l of landmarks) parts.push(`${l.label} ${l.side === "top" ? "beyond track 1" : `beyond track ${tracks}`}, toward the ${l.at < 0.5 ? "south" : "north"} end.`);
  return parts.join(" ");
}

/** The Station tier: a schematic SVG plan of tracks, platforms, tunnel and landmarks, with trains on their tracks. */
export function PlatformPlan(props: PlatformPlanProps) {
  const { tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt, className } = props;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const titleId = `${uid}-t`, descId = `${uid}-d`, hatchId = `${uid}-h`;

  // Lay rows out top to bottom: landmarks, then platforms and tracks in order, then landmarks.
  let y = landmarks.some((l) => l.side === "top") ? 36 : 20;
  const trackY: Record<number, number> = {};
  const platformRows: { i: number; y: number; h: number }[] = [];
  const addPlatforms = (after: number) => platforms.forEach((pl, i) => {
    if (pl.after !== after) return;
    const h = after > 0 && after < tracks ? 22 : 16;
    platformRows.push({ i, y, h });
    y += h + 6;
  });
  addPlatforms(0);
  for (let t = 1; t <= tracks; t++) {
    trackY[t] = y + 11;
    y += 22 + 6;
    addPlatforms(t);
  }
  const plan = { top: platformRows.length ? Math.min(...platformRows.map((r) => r.y)) : trackY[1] - 11, bottom: y - 6 };
  y += landmarks.some((l) => l.side === "bottom") ? 16 : 0;
  const H = y + 4;
  const px = (at: number) => X0 + at * (X1 - X0);
  const platX0 = px(0.22), platX1 = px(0.92);

  return (
    <svg className={cx(s.root, className)} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${titleId} ${descId}`}>
      <title id={titleId}>{`${props.station} platform plan`}</title>
      <desc id={descId}>{describe(props)}</desc>
      <defs>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" className={s.hatchBg} />
          <line x1="0" y1="0" x2="0" y2="6" className={s.hatchLine} />
        </pattern>
      </defs>
      <g aria-hidden="true">
        <text x={X1} y={12} className={s.north} textAnchor="end">North →</text>

        {platformRows.map(({ i, y: py, h }) => (
          <g key={`p${i}`}>
            <rect x={platX0} y={py} width={platX1 - platX0} height={h} rx={4} className={s.platform} style={closed.includes(i) ? { fill: `url(#${hatchId})` } : undefined} />
            {platforms[i].label || closed.includes(i) ? (
              <text x={platX0 + 6} y={py + h / 2 + 3.5} className={s.platformLabel}>{[platforms[i].label, closed.includes(i) ? "closed" : null].filter(Boolean).join(" · ")}</text>
            ) : null}
          </g>
        ))}

        {tunnelAt !== undefined ? (
          <g>
            <rect x={px(tunnelAt) - 5} y={plan.top} width={10} height={plan.bottom - plan.top} rx={3} className={s.tunnel} />
            {platformRows.map(({ i, y: py, h }) => <circle key={`r${i}`} cx={px(tunnelAt)} cy={py + h / 2} r={2.6} className={s.ramp} />)}
          </g>
        ) : null}

        {Array.from({ length: tracks }, (_, k) => k + 1).map((t) => (
          <g key={`t${t}`}>
            <text x={4} y={trackY[t] + 3.5} className={s.trackNo}>{t}</text>
            <line x1={X0 - 8} x2={X1} y1={trackY[t]} y2={trackY[t]} className={s.track} />
          </g>
        ))}

        {trains.filter((t) => trackY[t.track] !== undefined).map((t) => {
          const cx0 = px(STATUS_X[t.status]);
          const ty = trackY[t.track];
          return (
            <g key={`${t.number}-${t.track}`} className={cx(s.train, t.status === "departed" ? s.departed : s[t.service], s[t.status])}>
              <rect x={cx0 - 19} y={ty - 8} width={38} height={16} rx={5} className={s.pill} />
              <text x={cx0} y={ty + 3.5} textAnchor="middle" className={s.pillText}>{t.number}</text>
              <text x={cx0 + 23} y={ty + 3.5} className={s.status}>{t.status}</text>
            </g>
          );
        })}

        {landmarks.map((l) => (
          <text key={l.label} x={px(l.at)} y={l.side === "top" ? 28 : H - 6} textAnchor="middle" className={s.landmark}>{l.label}</text>
        ))}
      </g>
    </svg>
  );
}
