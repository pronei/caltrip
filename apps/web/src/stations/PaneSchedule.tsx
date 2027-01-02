import { useEffect, useState, type CSSProperties } from "react";
import { Provenance, Skeleton, TimeDisplay } from "@caltrip/ui";
import { Row } from "../islands/Row";
import { feedDates, feedDay } from "../lib/feed-dates";
import { useNow } from "../lib/live";
import { whenWords } from "../lib/service-days";
import type { PaneFile } from "../lib/stationPane";
import { nextBoard, type Leaves, type NextBoard, type ScheduleFile } from "./scheduled";
import c from "./PaneConnections.module.css";
import d from "./PaneDepartures.module.css";
import s from "./StationPane.module.css";

const EACH_WAY = 3;

const files = new Map<string, Promise<ScheduleFile>>();
/** A station's departures file, asked for once a visit; one that can't be had is asked for again the next time. */
function load(url: string): Promise<ScheduleFile> {
  let p = files.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.json() as Promise<ScheduleFile>;
    });
    p.catch(() => files.delete(url));
    files.set(url, p);
  }
  return p;
}

/** What to know about today's service, when it isn't the ordinary one. */
function todayWords({ covers, unusual }: NextBoard, { by, feed }: ScheduleFile): string | null {
  if (covers === "before") return `Today is before this schedule starts, on ${feedDay(feed.start)}.`;
  if (covers === "after") return `This schedule ended on ${feedDay(feed.end)}, and Caltrip has no newer one from ${by} yet.`;
  if (!unusual) return null;
  return unusual === "none" ? "No trains run today." : unusual === "other" ? "Today has a schedule of its own." : `Today runs on the ${unusual === "weekday" ? "weekday" : unusual === "saturday" ? "Saturday" : "Sunday"} schedule.`;
}

/** "in 7 min", "in 1 h 28 min": the nearest minute, as the boards count. */
const until = (row: Leaves, now: Date) => {
  const m = Math.max(0, Math.round((row.departsAt - now.getTime()) / 60_000));
  return m < 1 ? "Now" : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60} min`;
};

/**
 * The next departures at a station of a system Caltrip has the published timetable of, and no live word about: each
 * line each way, where each train goes, and whose schedule it is, for which dates. Which system it is comes with the file.
 */
export function PaneSchedule({ file }: { file: PaneFile }) {
  const [src, setSrc] = useState<ScheduleFile | "failed" | null>(null);
  const now = useNow();
  useEffect(() => {
    load(file.schedule!).then(setSrc, () => setSrc("failed"));
  }, []);
  const schedule = typeof src === "object" ? src : null;
  const board = schedule && now ? nextBoard(schedule, now, EACH_WAY) : null;
  const today = board && todayWords(board, schedule!);
  // A line that leaves one way only: it ends here, or its other track calls at another station.
  const oneWay = schedule?.ways.filter((w) => schedule.ways.filter((x) => x.said === w.said).length === 1) ?? [];
  return (
    <section className={s.section} aria-labelledby="pane-departures">
      <h3 id="pane-departures" className="ct-text-heading">Departures</h3>
      {src === "failed" ? <p role="status">Station details need a connection the first time.</p> : !board ? <Skeleton variant="row" count={EACH_WAY} /> : (
        <>
          <Provenance detail={`From ${schedule!.by}’s published schedule, ${feedDates(schedule!.feed.start, schedule!.feed.end)}.`} />
          {today ? <p className={d.none}>{today}</p> : null}
          {board.ways.map(({ way, rows, next }, i) => (rows.length || next || board.covers === "in") ? (
            <div key={i} className={d.way}>
              <h4 id={`pane-way-${i}`} className={`ct-text-label ${d.label}`}>
                <span className={c.dot} style={{ "--line": way.color } as CSSProperties} aria-hidden="true" /> {way.label} toward {way.toward}
              </h4>
              {rows.length ? (
                <ul className={s.card} aria-labelledby={`pane-way-${i}`}>
                  {rows.map((r) => (
                    <Row key={r.departsAt} carryKey={`pane-${i}-${r.departsAt}`}>
                      <div className={c.row}>
                        <span className={c.words}><TimeDisplay time={r.departs} /><span className={c.what}> to {r.to}</span></span>
                        <span className={c.what}>{until(r, now!)}</span>
                      </div>
                    </Row>
                  ))}
                </ul>
              ) : (
                <div>
                  {board.covers === "in" && board.unusual !== "none" ? <p className={d.none}>No more trains today</p> : null}
                  <p className={d.why}>{next ? `Next: ${whenWords(next, now!, schedule!.timezone)}, to ${next.to}.` : "The published schedule lists none in the next two weeks."}</p>
                </div>
              )}
            </div>
          ) : null)}
          {oneWay.map((w) => <p key={w.said} className={d.why}>{w.label} trains leave here only toward {w.toward}.</p>)}
          <p className={d.why}>
            Caltrip has no live data for {schedule!.by} yet, and no fares for it.
            {file.fares ? <> <a href={file.fares} rel="external">{schedule!.by}’s fares</a></> : null}
          </p>
        </>
      )}
    </section>
  );
}
