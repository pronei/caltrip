// The Area sheet's next departures of each rail or ferry system a Caltrain station connects to, from the live
// service's `connections:<station>` view: per system a heading, up to four rows (the line's colour beside its name,
// the destination, the time and "in 4 min") and one line saying where the times came from. Part of the Area mode
// (./area.tsx, ./modes.ts): the island takes it from there, never by a static import.
import type { ConnectionDeparture, ConnectionsView, LiveStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { Skeleton, TimeDisplay } from "@caltrip/ui";
import type { ReactElement } from "react";
import { cx } from "../map/format";
import { swatchColor } from "./network";
import { feedOwner } from "./words";
import s from "./BayMap.module.css";

/** Rows per system. */
export const CONNECTION_ROWS = 4;
/** A departure this long gone (ms) has left; the next view drops it. */
const GONE_MS = 60_000;
export const NO_LIVE_TIMES = "No live times right now";

/** Short names for the heading, "BART · Millbrae". */
const SHORT: Record<SystemId, string> = { caltrain: "Caltrain", bart: "BART", vta: "VTA", muni: "Muni", ferry: "Ferry", rail: "Rail" };

const HHMM = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "BART · Millbrae": the station's name without the system's own name on the end. */
function heading(system: SystemId, name: string): string {
  const short = SHORT[system];
  const bare = name.replace(new RegExp(`\\s+${short}$`, "i"), "").replace(new RegExp(`^${short}\\s+`, "i"), "");
  return `${short} · ${bare || name}`;
}

/** "now", "in 4 min": whole minutes, never negative. */
function inMinutes(at: number, now: number): string {
  const m = Math.max(0, Math.round((at - now) / 60_000));
  return m === 0 ? "now" : `in ${m} min`;
}

/** The system's source line: live beats estimated beats the timetable; a replay says it is illustrative. */
function sourceLine(rows: ConnectionDeparture[], feed: string): string {
  const said = rows.some((d) => d.source === "live") ? "Live from 511"
    : rows.some((d) => d.source === "estimated") ? `Estimated from ${feedOwner(feed)} stop times`
    : "From the timetable";
  return rows.some((d) => d.provenance === "illustrative") ? `${said}, replayed (illustrative)` : said;
}

export type ConnectionsLiveProps = { view: ConnectionsView | null; status: LiveStatus; now: number; expected?: SystemId[] };

export function ConnectionsLive(p: ConnectionsLiveProps): ReactElement | null {
  if (!p.view) {
    const expected = p.expected ?? [];
    if (!expected.length) return null;
    const waiting = p.status === "connecting" || p.status === "live" || p.status === "reconnecting";
    return (
      <div className={s.conns}>
        {expected.map((id) => (
          <section key={id} className={s.conn} aria-label={`${SYSTEM_NAME[id]} departures`}>
            <h4 className={cx(s.connHead, "ct-text-label")}>{SHORT[id]}</h4>
            {waiting ? <Skeleton variant="row" count={2} /> : <p className={s.empty}>{NO_LIVE_TIMES}</p>}
          </section>
        ))}
      </div>
    );
  }
  if (!p.view.systems.length) return null;
  return (
    <div className={s.conns}>
      {p.view.systems.map((sys) => {
        const rows = sys.departures
          .filter((d) => Date.parse(d.at) >= p.now - GONE_MS)
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
          .slice(0, CONNECTION_ROWS);
        const mixed = rows.some((d) => d.source !== "timetable") && rows.some((d) => d.source === "timetable");
        return (
          <section key={sys.system} className={s.conn} aria-label={`${SYSTEM_NAME[sys.system]} departures`}>
            <h4 className={cx(s.connHead, "ct-text-label")}>{heading(sys.system, sys.name)}</h4>
            {rows.length ? (
              <>
                <ul className={s.connRows}>
                  {rows.map((d) => {
                    const t = Date.parse(d.at);
                    return (
                      <li key={`${d.line}-${d.at}-${d.destination ?? ""}`} className={s.connRow} data-conn-row="">
                        <span className={s.connLine}>
                          <span className={s.connSwatch} style={{ background: swatchColor(sys.system, d.color) }} aria-hidden="true" />
                          <span className={s.connLineName}>{d.lineName}</span>
                        </span>
                        <span className={s.connDest}>
                          {d.destination ? <>to {d.destination}</> : null}
                          {mixed && d.source === "timetable" ? <span className={s.connTag}> · timetable</span> : null}
                        </span>
                        <span className={s.connWhen}>
                          <TimeDisplay time={HHMM.format(t)} />
                          <span className={s.connIn}>{inMinutes(t, p.now)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className={s.connSource} data-conn-source="">{sourceLine(rows, sys.feed)}</p>
              </>
            ) : (
              <p className={s.empty}>{sys.note ?? NO_LIVE_TIMES}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
