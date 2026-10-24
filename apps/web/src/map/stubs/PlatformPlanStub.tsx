// Stub of the kit's PlatformPlan (docs/kit.md › Map; thread/kit has the same props) until the kit merges; then
// import { PlatformPlan } from "@caltrip/ui". Two extensions, marked below, are proposed to the kit: `trackLabels`
// (29 of the 30 stations publish no track numbers, only a platform per direction) and a train's `direction` (a
// northbound train arrives at the south end). The layout is schematic: rows are tracks, north is to the right.
import { TrainChip } from "@caltrip/ui";
import type { Service } from "../data/types";
import { cx } from "../format";
import s from "./PlatformPlanStub.module.css";

export type PlanTrain = {
  number: string | number;
  service: Service;
  track: number;
  status: "boarding" | "arriving" | "departed";
  /** Extension: which way it runs; without it, trains arrive at the north end as in the kit. */
  direction?: "nb" | "sb";
};

export type PlatformPlanStubProps = {
  /** Station name, for the description. */
  station: string;
  /** Number of tracks, drawn as rows numbered from the top. */
  tracks: number;
  /** A platform after track 0 or after the last track is a side platform; between two tracks, an island. */
  platforms: { after: number; label?: string }[];
  trains?: PlanTrain[];
  /** Indexes into `platforms` that are closed: drawn hatched and described as closed. */
  closed?: number[];
  /** Depot, plaza, VTA stop and the like, above or below the plan, `at` 0 (south) to 1 (north). */
  landmarks?: { label: string; side: "top" | "bottom"; at: number }[];
  /** The pedestrian tunnel under the tracks, 0–1 along the platforms, with a ramp dot on each platform. */
  tunnelAt?: number;
  /** Extension: names for tracks that have no published number ("Northbound"). */
  trackLabels?: Record<number, string>;
  className?: string;
};

const SERVICE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };
const STATUS: Record<PlanTrain["status"], string> = { boarding: "boarding", arriving: "arriving", departed: "left" };
const AT = { south: s.atSouth, platform: s.atPlatform, north: s.atNorth };

/** Where on its track a train is drawn: at the platform, or at the end it comes in from or left by. */
function end(t: PlanTrain): "south" | "platform" | "north" {
  if (t.status === "boarding") return "platform";
  const north = t.direction === "nb" ? t.status === "departed" : t.status === "arriving";
  return north ? "north" : "south";
}

const trackName = (t: number, labels?: Record<number, string>) => labels?.[t] ?? `track ${t}`;

export function describePlan(p: PlatformPlanStubProps): string {
  const { station, tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt, trackLabels } = p;
  const name = (t: number) => trackName(t, trackLabels);
  const parts = [`Schematic plan of ${station}: ${tracks} tracks, ${trackLabels ? "one per direction" : "numbered from the top"}, north to the right.`];
  platforms.forEach((pl, i) => {
    const island = pl.after > 0 && pl.after < tracks;
    const where = island ? `Island platform between ${name(pl.after)} and ${name(pl.after + 1)}` : `Side platform beside ${name(pl.after === 0 ? 1 : tracks)}`;
    parts.push(`${where}${closed.includes(i) ? ", closed" : ""}.`);
  });
  if (tunnelAt !== undefined) parts.push("A pedestrian tunnel under the tracks joins the platforms, with ramps.");
  parts.push(trains.length ? trains.map((t) => `${SERVICE[t.service]} train ${t.number} ${STATUS[t.status]} on ${name(t.track)}.`).join(" ") : "No trains at the platforms right now.");
  for (const l of landmarks) parts.push(`${l.label} ${l.side === "top" ? `beyond ${name(1)}` : `beyond ${name(tracks)}`}, toward the ${l.at < 0.5 ? "south" : "north"} end.`);
  return parts.join(" ");
}

export function PlatformPlanStub(p: PlatformPlanStubProps) {
  const { tracks, platforms, trains = [], closed = [], landmarks = [], tunnelAt, trackLabels } = p;
  const label = (t: number) => trackLabels?.[t] ?? `Track ${t}`;
  const rows: ({ track: number } | { platform: number })[] = [];
  for (let after = 0; after <= tracks; after++) {
    platforms.forEach((pl, i) => pl.after === after && rows.push({ platform: i }));
    if (after < tracks) rows.push({ track: after + 1 });
  }
  // Landmarks keep their order and their spacing where the row has room, and pack together (never overlap) where not:
  // the gaps between them are spacers that grow in proportion to the distance along the platforms.
  const marks = (side: "top" | "bottom") => {
    const list = landmarks.filter((l) => l.side === side).sort((a, b) => a.at - b.at);
    if (!list.length) return null;
    return (
      <div className={s.landmarks} aria-hidden="true">
        {list.map((l, i) => (
          <span key={l.label} className={s.landmarkSlot}>
            <i className={s.gap} style={{ flexGrow: l.at - (i ? list[i - 1].at : 0) }} />
            <span className={s.landmark}>{l.label}</span>
          </span>
        ))}
        <i className={s.gap} style={{ flexGrow: 1 - list[list.length - 1].at }} />
      </div>
    );
  };
  return (
    <div className={cx(s.root, p.className)} role="img" aria-label={describePlan(p)}>
      <div className={s.north} aria-hidden="true">
        North
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </div>
      <div className={s.plan}>
        {marks("top")}
        <div className={cx(s.rows, tunnelAt !== undefined && s.withTunnel)} style={{ ["--tunnel" as string]: tunnelAt ?? 0 }}>
          {tunnelAt !== undefined ? <div className={s.tunnel}><span>Tunnel</span></div> : null}
          {rows.map((row) => {
            if ("track" in row) {
              return (
                <div key={`t${row.track}`} className={s.track}>
                  <span className={s.trackLabel}>{label(row.track)}</span>
                  <span className={s.rail} />
                  {trains.filter((t) => t.track === row.track).map((t) => (
                    <span key={t.number} className={cx(s.train, AT[end(t)])}>
                      <TrainChip number={t.number} service={t.service} departed={t.status === "departed"} size="sm" />
                      <span className={s.status}>{STATUS[t.status]}</span>
                    </span>
                  ))}
                </div>
              );
            }
            const pl = platforms[row.platform];
            const isClosed = closed.includes(row.platform);
            const island = pl.after > 0 && pl.after < tracks;
            return (
              <div key={`p${row.platform}`} className={cx(s.platform, isClosed && s.closed)}>
                <span className={s.platformLabel}>{isClosed ? "Closed" : pl.label ?? (island ? "Island platform" : "Platform")}</span>
                {tunnelAt !== undefined ? <i className={s.ramp} /> : null}
              </div>
            );
          })}
        </div>
        {marks("bottom")}
      </div>
    </div>
  );
}
