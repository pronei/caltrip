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
  /**
   * Which way the train runs. Southbound (the default) comes in at the north end and leaves by the south;
   * northbound is the mirror image, so it arrives on the left and departs to the right.
   */
  direction?: "nb" | "sb";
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
  /**
   * Words in place of track numbers, by track: `{ 1: "Northbound", 2: "Southbound" }` for the many stations that
   * publish no track numbers, only a platform per direction. Tracks without an entry keep their number.
   */
  trackLabels?: Record<number, string>;
  /** Tracks out of use: drawn dashed with "closed" written on them, and described as closed. */
  closedTracks?: number[];
  className?: string;
};

const W = 358;
const X0 = 26;
const X1 = W - 8;
/** Width of a label character at the plan's 10px bold sans, for sizing the gutter that holds track names. */
const LABEL_CHAR = 6.2;
const SERVICE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };
const DIRECTION = { nb: "Northbound", sb: "Southbound" } as const;
/** Where a pill sits along its track, 0 = south (left) to 1 = north (right), by status, for a southbound train. */
const STATUS_X = { departed: 0.08, boarding: 0.45, arriving: 0.72 };

/** Northbound trains run left to right: they arrive at the south end and leave by the north. */
function pillAt(t: PlatformPlanTrain): number {
  if (t.direction !== "nb" || t.status === "boarding") return STATUS_X[t.status];
  return t.status === "arriving" ? STATUS_X.departed : STATUS_X.arriving;
}

function describe(p: PlatformPlanProps): string {
  const { station, tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt, trackLabels, closedTracks = [] } = p;
  const name = (t: number) => (trackLabels?.[t] ? `the ${trackLabels[t]} track` : `track ${t}`);
  const parts = [`Schematic plan of ${station}: ${tracks} tracks, ${trackLabels ? "one per direction" : "numbered from the top"}, north to the right.`];
  platforms.forEach((pl, i) => {
    const island = pl.after > 0 && pl.after < tracks;
    const where = island ? `Island platform between ${name(pl.after)} and ${name(pl.after + 1)}` : `Side platform beside ${name(pl.after === 0 ? 1 : tracks)}`;
    parts.push(`${where}${pl.label ? ` (${pl.label})` : ""}${closed.includes(i) ? ", closed" : ""}.`);
  });
  for (const t of closedTracks) parts.push(`${name(t).replace(/^./, (c) => c.toUpperCase())} is closed.`);
  if (tunnelAt !== undefined) parts.push("A pedestrian tunnel under the tracks joins the platforms, with ramps.");
  for (const t of trains) parts.push(`${t.direction ? `${DIRECTION[t.direction]} ` : ""}${SERVICE[t.service]} train ${t.number} ${t.status} on ${name(t.track)}.`);
  for (const l of landmarks) parts.push(`${l.label} ${l.side === "top" ? `beyond ${name(1)}` : `beyond ${name(tracks)}`}, toward the ${l.at < 0.5 ? "south" : "north"} end.`);
  return parts.join(" ");
}

/** The Station tier: a schematic SVG plan of tracks, platforms, tunnel and landmarks, with trains on their tracks. */
export function PlatformPlan(props: PlatformPlanProps) {
  const { tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt, trackLabels, closedTracks = [], className } = props;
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
  // Track names need a wider gutter than numbers do.
  const longest = Math.max(0, ...Object.values(trackLabels ?? {}).map((l) => l.length));
  const x0 = longest ? Math.max(X0, Math.ceil(12 + longest * LABEL_CHAR)) : X0;
  const px = (at: number) => x0 + at * (X1 - x0);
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

        {Array.from({ length: tracks }, (_, k) => k + 1).map((t) => {
          const isClosed = closedTracks.includes(t);
          return (
            <g key={`t${t}`} className={isClosed ? s.closedTrack : undefined}>
              {trackLabels?.[t] ? (
                <text x={4} y={trackY[t] + 3.5} className={s.trackName}>{trackLabels[t]}</text>
              ) : (
                <text x={4} y={trackY[t] + 3.5} className={s.trackNo}>{t}</text>
              )}
              <line x1={x0 - 8} x2={X1} y1={trackY[t]} y2={trackY[t]} className={s.track} />
              {isClosed ? <text x={px(0.08)} y={trackY[t] + 3.5} className={s.closedLabel}>closed</text> : null}
            </g>
          );
        })}

        {trains.filter((t) => trackY[t.track] !== undefined).map((t) => {
          const cx0 = px(pillAt(t));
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
