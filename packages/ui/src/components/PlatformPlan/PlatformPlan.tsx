import { useId, type CSSProperties } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { cx } from "../../lib/format";
import { brake } from "../../lib/motion/brake";
import s from "./PlatformPlan.module.css";

export type PlatformPlanPlatform = {
  /** The platform sits after this track (0 = above track 1). Between two tracks it is an island; at either edge, a side platform. */
  after: number;
  label?: string;
};
export type PlatformPlanState = "arriving" | "at-platform" | "departing";
export type PlatformPlanTrain = {
  number: string | number;
  service: Service;
  track: number;
  /**
   * Which way the train runs. Southbound (the default) comes in at the north end (right) and leaves by the south;
   * northbound is the mirror image.
   */
  direction?: "nb" | "sb";
  /**
   * "arriving" brakes in from its approach end, "at-platform" stands at the platform's middle, "departing" pulls out
   * by the far end, "next" is a dashed outline at the approach end that doesn't move. "boarding" and "departed" are
   * the old names for "at-platform" and "departing" and are still accepted.
   */
  status: PlatformPlanState | "next" | "boarding" | "departed";
  /** For "next": "in 13 min", "in 13 min, scheduled". */
  note?: string;
};
export type PlatformPlanBanner = {
  state: PlatformPlanState;
  text: string;
  /** The train's number: with it a banner keeps its node while its state holds, even if a time in its text changes. */
  id?: string;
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
  /**
   * One line per train in a passing state, under the plan, in a polite status region: "Now arriving · Express 522 ·
   * southbound platform". Keep a banner's text the same while its state holds, so it is announced once.
   */
  banners?: PlatformPlanBanner[];
  /** Indexes into `platforms` that are closed: drawn dashed with "closed" written on them, and described as closed. */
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
  /** Where each end of the line leads, written under the plan: `{ south: "San Jose", north: "San Francisco" }`. */
  ends?: { south: string; north: string };
  className?: string;
};

const SERVICE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };
const DIRECTION = { nb: "Northbound", sb: "Southbound" } as const;
type Drawn = PlatformPlanState | "next";
const OLD: Record<PlatformPlanTrain["status"], Drawn> = { arriving: "arriving", "at-platform": "at-platform", departing: "departing", next: "next", boarding: "at-platform", departed: "departing" };
const WORDS: Record<Drawn, string> = { arriving: "now arriving on", "at-platform": "at the platform on", departing: "now departing from", next: "next on" };
/**
 * Where a train's middle sits along its track, 0 = south (left) to 1 = north (right), for a southbound train: it
 * brakes to a stop short of the platform's middle, stands at the middle, and pulls out by the south end, its number still in view until it is gone.
 * Northbound is the mirror image. A next train's outline is anchored at its approach end (`next` is that end's edge).
 */
const AT: Record<Drawn, number> = { arriving: 0.8, "at-platform": 0.5, departing: 0.2, next: 0.96 };
/** The plan's width the motion durations are sized for: a phone's. */
const NOMINAL_W = 300;

const at = (state: Drawn, dir: "nb" | "sb") => (dir === "nb" ? 1 - AT[state] : AT[state]);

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
  for (const t of trains) {
    const state = OLD[t.status];
    parts.push(`${t.direction ? `${DIRECTION[t.direction]} ` : ""}${SERVICE[t.service]} train ${t.number} ${WORDS[state]} ${name(t.track)}${state === "next" && t.note ? `, ${t.note}` : ""}.`);
  }
  for (const l of landmarks) parts.push(`${l.label} ${l.side === "top" ? `beyond ${name(1)}` : `beyond ${name(tracks)}`}, toward the ${l.at < 0.5 ? "south" : "north"} end.`);
  return parts.join(" ");
}

/** Two rails on their ties, drawn edge to edge: ties are one dashed stroke, so each lands on whole pixels at any width. */
function Rails({ closed }: { closed: boolean }) {
  return (
    <svg className={cx(s.rails, closed && s.closedRails)} aria-hidden="true" focusable="false">
      <line className={s.ties} x1="0" x2="100%" y1="8" y2="8" />
      <line className={s.rail} x1="0" x2="100%" y1="4" y2="4" />
      <line className={s.rail} x1="0" x2="100%" y1="12" y2="12" />
    </svg>
  );
}

function Train({ t, edge }: { t: PlatformPlanTrain; edge: "top" | "bottom" | null }) {
  const state = OLD[t.status];
  const dir = t.direction ?? "sb";
  const x = at(state, dir);
  // A train travels as itself: it enters with Arrive (solid: its number never fades), glides to the platform's middle
  // and pulls out with Depart's curve. Each move's length follows its distance.
  const enter = dir === "nb" ? -1 : 1;
  const style = {
    "--at": String(x),
    "--ct-from-x": `${Math.round(enter * NOMINAL_W * 0.5)}px`,
    "--ct-ms": `${brake(NOMINAL_W * (state === "departing" ? 0.3 : state === "at-platform" ? 0.3 : 0.5))}ms`,
  } as CSSProperties;
  if (state === "next") {
    return (
      <span data-train={t.number} data-status="next" className={cx(s.next, s[dir])} style={style}>
        <span className={s.nextNum}>{t.number}</span>
        {t.note ? <><span aria-hidden="true">·</span><span>{t.note}</span></> : null}
      </span>
    );
  }
  return (
    <span
      data-train={t.number}
      data-status={state}
      className={cx(s.pill, s[t.service], s[dir], s[state], state === "at-platform" && edge && s[`edge-${edge}`], state === "arriving" && "ct-arrive-solid")}
      style={style}
    >
      <span className={s.cab} />
      <span className={s.num}>{t.number}</span>
      <span className={s.word}>{SERVICE[t.service]}</span>
    </span>
  );
}

function Banner({ b }: { b: PlatformPlanBanner }) {
  const [head, ...rest] = b.text.split(" · ");
  return (
    <p className={cx(s.banner, s[`b-${b.state}`])} data-banner={b.id}>
      <span data-dot aria-hidden="true" className={s.dot}>
        {b.state === "departing" ? null : <span className={cx(s.ring, "ct-signal")} />}
      </span>
      <span className={s.bannerText}>
        <span className={s.bannerHead}>{head}</span>
        {rest.length ? <><span className="ct-sr"> · </span><span className={s.bannerRest}>{rest.join(" · ")}</span></> : null}
      </span>
    </p>
  );
}

/**
 * The Station view's plan: tracks as rows (north to the right), side and island platforms as labelled slabs, the
 * tunnel and landmarks, trains in their passing states, and a banner under it for each.
 */
export function PlatformPlan(props: PlatformPlanProps) {
  const { tracks, platforms, trains = [], banners = [], closed = [], landmarks = [], tunnelAt, trackLabels, closedTracks = [], ends, className } = props;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const titleId = `${uid}-t`, descId = `${uid}-d`;
  const dense = tracks > 3;
  // Track names need a wider gutter than numbers do: 11px bold spaced capitals run about 8.2px a letter.
  const longest = Math.max(0, ...Object.values(trackLabels ?? {}).map((l) => l.length));
  const gutter = longest ? Math.ceil(longest * 8.2) + 16 : 24;

  // Rows top to bottom: platforms after track 0, then each track followed by the platforms after it.
  type Row = { kind: "platform"; i: number } | { kind: "track"; t: number };
  const rows: Row[] = [];
  const addPlatforms = (after: number) => platforms.forEach((pl, i) => { if (pl.after === after) rows.push({ kind: "platform", i }); });
  addPlatforms(0);
  for (let t = 1; t <= tracks; t++) {
    rows.push({ kind: "track", t });
    addPlatforms(t);
  }
  // The platform a standing train boards from: the one below its track, else the one above.
  const edgeOf = (track: number): "top" | "bottom" | null =>
    platforms.some((p) => p.after === track) ? "bottom" : platforms.some((p) => p.after === track - 1) ? "top" : null;
  const top = landmarks.filter((l) => l.side === "top");
  const bottom = landmarks.filter((l) => l.side === "bottom");
  const landmarkRow = (ls: PlatformPlanLandmark[]) =>
    ls.length ? (
      <div className={s.landmarks}>
        <span />
        <span className={s.area}>{ls.map((l) => <span key={l.label} className={s.landmark} style={{ "--at": String(l.at) } as CSSProperties}>{l.label}</span>)}</span>
      </div>
    ) : null;

  return (
    <div className={cx(s.root, dense && s.dense, className)} style={{ "--gutter": `${gutter}px` } as CSSProperties}>
      <div className={s.plan} role="img" aria-labelledby={`${titleId} ${descId}`}>
        <span id={titleId} hidden>{`${props.station} platform plan`}</span>
        <span id={descId} data-desc hidden>{describe(props)}</span>
        <div className={s.north} aria-hidden="true"><span />North →</div>
        {landmarkRow(top)}
        <div className={s.rows}>
          {rows.map((r) => {
            if (r.kind === "platform") {
              const pl = platforms[r.i];
              const isClosed = closed.includes(r.i);
              const island = pl.after > 0 && pl.after < tracks;
              const label = [pl.label, isClosed ? "closed" : null].filter(Boolean).join(" · ");
              return (
                <div key={`p${r.i}`} className={cx(s.row, s.platformRow)}>
                  <span />
                  <span className={s.area}>
                    <span className={cx(s.platform, island && s.island, isClosed && s.closedPlatform)}>
                      {label ? <span className={s.platformLabel}>{label}</span> : null}
                    </span>
                    {tunnelAt !== undefined ? <span className={s.ramp} style={{ "--at": String(tunnelAt) } as CSSProperties} /> : null}
                  </span>
                </div>
              );
            }
            const t = r.t;
            const isClosed = closedTracks.includes(t);
            return (
              <div key={`t${t}`} className={cx(s.row, s.trackRow)}>
                {trackLabels?.[t] ? <span className={s.trackName}>{trackLabels[t]}</span> : <span className={s.trackNo}>{t}</span>}
                <span className={cx(s.area, s.track)}>
                  <Rails closed={isClosed} />
                  {isClosed ? <span className={s.closedLabel}>closed</span> : null}
                  {trains.filter((x) => x.track === t).map((x) => <Train key={String(x.number)} t={x} edge={edgeOf(t)} />)}
                </span>
              </div>
            );
          })}
          {tunnelAt !== undefined ? (
            <div className={s.tunnelBox} aria-hidden="true">
              <span />
              <span className={s.area}><span className={s.tunnel} style={{ "--at": String(tunnelAt) } as CSSProperties} /></span>
            </div>
          ) : null}
        </div>
        {landmarkRow(bottom)}
        {ends ? (
          <div className={s.ends} aria-hidden="true"><span>← {ends.south}</span><span>{ends.north} →</span></div>
        ) : null}
      </div>
      <div className={s.banners} role="status" aria-live="polite" aria-atomic="false">
        {banners.map((b) => <Banner key={b.id ? `${b.id}|${b.state}` : `${b.state}|${b.text}`} b={b} />)}
      </div>
    </div>
  );
}
