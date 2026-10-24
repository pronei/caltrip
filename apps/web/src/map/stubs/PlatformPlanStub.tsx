// Stub of the kit's PlatformPlan (docs/kit.md › Map) until the kit's Map group merges; then import { PlatformPlan }
// from "@caltrip/ui". Same props, plus `trackLabels` (a station without published track numbers names its tracks by
// direction) and `station` for the description. The layout is schematic: rows are tracks, north is to the right.
import { TrainChip } from "@caltrip/ui";
import type { Service } from "../data/types";
import { cx } from "../format";
import s from "./PlatformPlanStub.module.css";

export type PlanTrain = {
  number: string;
  service: Service;
  serviceName: string;
  track: number;
  status: "boarding" | "arriving" | "departed";
  /** Northbound trains run left to right. */
  direction: "nb" | "sb";
};

export type PlatformPlanStubProps = {
  station: string;
  /** Tracks are numbered from the bottom row up. */
  tracks: number;
  trackLabels?: Record<number, string>;
  platforms: { kind: "side" | "island"; beside: number[] }[];
  trains: PlanTrain[];
  /** Tracks whose platform edge is closed (drawn hatched). */
  closed?: number[];
  landmarks?: { below?: string[]; belowRight?: string; tunnel?: boolean };
  className?: string;
};

const STATUS: Record<PlanTrain["status"], string> = { boarding: "boarding", arriving: "arriving", departed: "left" };

type Row = { kind: "track"; track: number } | { kind: "platform"; beside: number[]; side: boolean };

/** Rows from the top: the highest track first, island platforms between their two tracks, side platforms outside. */
function rows(tracks: number, platforms: PlatformPlanStubProps["platforms"]): Row[] {
  const side = (t: number) => platforms.some((p) => p.kind === "side" && p.beside.includes(t));
  const island = (a: number, b: number) => platforms.find((p) => p.kind === "island" && p.beside.includes(a) && p.beside.includes(b));
  const out: Row[] = [];
  for (let t = tracks; t >= 1; t--) {
    if (t === tracks && side(t)) out.push({ kind: "platform", beside: [t], side: true });
    out.push({ kind: "track", track: t });
    const between = t > 1 ? island(t, t - 1) : undefined;
    if (between) out.push({ kind: "platform", beside: between.beside, side: false });
    if (t === 1 && side(1) && tracks > 1) out.push({ kind: "platform", beside: [1], side: true });
  }
  return out;
}

const trackName = (t: number, labels?: Record<number, string>) => labels?.[t] ?? `Track ${t}`;

export function describePlan(p: PlatformPlanStubProps): string {
  const parts = [`Schematic plan of ${p.station}, north to the right.`];
  parts.push(
    `${p.tracks} tracks, ${p.platforms.map((x) => (x.kind === "island" ? `an island platform between ${x.beside.map((t) => trackName(t, p.trackLabels).toLowerCase()).join(" and ")}` : `a side platform beside ${trackName(x.beside[0], p.trackLabels).toLowerCase()}`)).join(", ")}.`,
  );
  if (p.closed?.length) parts.push(`The platform at ${p.closed.map((t) => trackName(t, p.trackLabels).toLowerCase()).join(", ")} is closed.`);
  parts.push(
    p.trains.length
      ? `Trains: ${p.trains.map((t) => `${t.serviceName} ${t.number} ${STATUS[t.status]} on ${trackName(t.track, p.trackLabels).toLowerCase()}`).join("; ")}.`
      : "No trains at the platforms right now.",
  );
  const marks = [...(p.landmarks?.below ?? []), p.landmarks?.belowRight].filter(Boolean);
  if (marks.length || p.landmarks?.tunnel) parts.push(`${[marks.length ? `${marks.join(", ")} along the bottom` : "", p.landmarks?.tunnel ? "a tunnel under the tracks to every platform" : ""].filter(Boolean).join("; ")}.`);
  return parts.join(" ");
}

export function PlatformPlanStub(p: PlatformPlanStubProps) {
  return (
    <div className={cx(s.root, p.className)} role="img" aria-label={describePlan(p)}>
      <div className={s.north} aria-hidden="true">
        North
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </div>
      <div className={s.plan}>
        <div className={s.rows}>
          {p.landmarks?.tunnel ? <div className={s.tunnel}><span>Tunnel</span></div> : null}
          {rows(p.tracks, p.platforms).map((row, i) => {
            if (row.kind === "track") {
              return (
                <div key={`t${row.track}`} className={s.track}>
                  <span className={s.trackLabel}>{trackName(row.track, p.trackLabels)}</span>
                  <span className={s.rail} />
                  {p.trains
                    .filter((t) => t.track === row.track)
                    .map((t) => (
                      <span key={t.number} className={cx(s.train, s[t.status], s[t.direction])}>
                        <TrainChip number={t.number} service={t.service} departed={t.status === "departed"} size="sm" />
                        <span className={s.status}>{STATUS[t.status]}</span>
                      </span>
                    ))}
                </div>
              );
            }
            const closed = row.beside.some((t) => p.closed?.includes(t));
            return (
              <div key={`p${i}`} className={cx(s.platform, closed && s.closed)}>
                <span className={s.platformLabel}>{closed ? "Closed" : row.side ? "Platform" : "Island platform"}</span>
                {p.landmarks?.tunnel ? <i className={s.ramp} /> : null}
              </div>
            );
          })}
        </div>
      </div>
      {p.landmarks?.below?.length || p.landmarks?.belowRight ? (
        <div className={s.landmarks} aria-hidden="true">
          {p.landmarks?.below?.map((l) => <span key={l} className={s.landmark}>{l}</span>)}
          {p.landmarks?.belowRight ? <span className={cx(s.landmark, s.right)}>{p.landmarks.belowRight}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
