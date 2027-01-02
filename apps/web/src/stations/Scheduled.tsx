import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Provenance, TimeDisplay } from "@caltrip/ui";
import { Row } from "../islands/Row";
import { feedDates, feedDay } from "../lib/feed-dates";
import { useNow } from "../lib/live";
import { whenWords } from "../lib/service-days";
import { nextBoard, type Leaves, type NextBoard, type ScheduleFile } from "./scheduled";

export const EACH_WAY = 3;

/** What each part is styled by. The pane has CSS modules; a station's page has plain names, written in the page (components/ScheduledStation.astro). */
export type ScheduledLook = Record<"way" | "label" | "dot" | "rows" | "row" | "words" | "what" | "strong" | "small", string>;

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

type Props = {
  /** The station's departures file (lib/stationSchedule.ts). */
  url: string;
  /** The system's own page of fares. */
  fares?: string;
  look: ScheduledLook;
  /** The heading over each way: one under the part's own. */
  heading: "h3" | "h4";
  /** What stands here until the file has come. */
  waiting: ReactNode;
};

/**
 * The next departures at a station of a system Caltrip has the published timetable of, and no live word about: each
 * line each way, where each train goes, and whose schedule it is, for which dates. Which system it is comes with the
 * file. In the pane and on the station's page.
 */
export function Scheduled({ url, fares, look: c, heading: H, waiting }: Props) {
  const [src, setSrc] = useState<ScheduleFile | "failed" | null>(null);
  const now = useNow();
  useEffect(() => {
    load(url).then(setSrc, () => setSrc("failed"));
  }, []);
  const schedule = typeof src === "object" ? src : null;
  const board = schedule && now ? nextBoard(schedule, now, EACH_WAY) : null;
  if (src === "failed") return <p role="status">Station details need a connection the first time.</p>;
  if (!board) return waiting;
  const { by, feed, ways, timezone } = schedule!, today = todayWords(board, schedule!);
  // A line that leaves one way only: it ends here, or its other track calls at another station.
  const oneWay = ways.filter((w) => ways.filter((x) => x.said === w.said).length === 1);
  return (
    <>
      <Provenance detail={`From ${by}’s published schedule, ${feedDates(feed.start, feed.end)}.`} />
      {today ? <p className={c.strong}>{today}</p> : null}
      {board.ways.map(({ way, rows, next }, i) => (rows.length || next || board.covers === "in") ? (
        <div key={i} className={c.way}>
          <H id={`way-${i}`} className={`ct-text-label ${c.label}`}>
            <span className={c.dot} style={{ "--line": way.color } as CSSProperties} aria-hidden="true" /> {way.label} to {way.toward}
          </H>
          {rows.length ? (
            <ul className={c.rows} aria-labelledby={`way-${i}`}>
              {rows.map((r) => (
                <Row key={r.departsAt} carryKey={`way-${i}-${r.departsAt}`}>
                  <div className={c.row}>
                    <span className={c.words}><TimeDisplay time={r.departs} /><span className={c.what}> to {r.to}</span></span>
                    <span className={c.what}>{until(r, now!)}</span>
                  </div>
                </Row>
              ))}
            </ul>
          ) : (
            <div>
              {board.covers === "in" && board.unusual !== "none" ? <p className={c.strong}>No more trains today</p> : null}
              <p className={c.small}>{next ? `Next: ${whenWords(next, now!, timezone)}, to ${next.to}.` : "The published schedule lists none in the next two weeks."}</p>
            </div>
          )}
        </div>
      ) : null)}
      {oneWay.map((w) => <p key={w.said} className={c.small}>{w.label} trains run only to {w.toward} from here.</p>)}
      <p className={c.small}>
        Caltrip has no live data for {by} yet, and no fares for it.
        {fares ? <> <a href={fares} rel="external">{by}’s fares</a></> : null}
      </p>
    </>
  );
}
