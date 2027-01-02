import { useEffect, useMemo, useState } from "react";
import type { StationView } from "@caltrip/data/live/browser";
import { AlertCard, Button, DepartureRow, Provenance, Skeleton } from "@caltrip/ui";
import { PageSources } from "../islands/PageSources";
import { Row } from "../islands/Row";
import { alertsFrom, alertTopic, stationNotices, whereLabel } from "../lib/alerts";
import { boardAt, LATE_SLACK, liveBoard, minutesUntil } from "../lib/board";
import { useLive, useNow } from "../lib/live";
import { LIVE_URL, SCENARIO } from "../lib/mode";
import { formatClock } from "../map/format";
import type { PaneFile } from "../lib/stationPane";
import { loadOrigin, svc, type Origin } from "../lib/trips";
import d from "./PaneDepartures.module.css";
import s from "./StationPane.module.css";

/** As the station's board: how long the rows wait for the live service, so a notice above them lands with them. */
const LIVE_WAIT_MS = 1500;
const EACH_WAY = 3;
const WAYS = [{ id: "nb", label: "Northbound" }, { id: "sb", label: "Southbound" }] as const;
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });

type Props = { file: PaneFile; /** A Caltrain station's name by its id, for where each train goes. */ name: (id: string) => string };

/**
 * A Caltrain station's part of the pane: planning from or to it, the alerts that name it, and the next three trains each
 * way. The rows are its board's (the same file, the same window, 511's word laid over it the same way) and say where
 * they come from in the board's words. The live stream is open only while this is on the page.
 */
export function PaneDepartures({ file, name }: Props) {
  const { id } = file, empty = file.empty!;
  const unserved = empty.nb.title === empty.sb.title;
  const [src, setSrc] = useState<Origin["src"] | "failed" | null>(null);
  const live = useLive<StationView>(SCENARIO ? null : id);
  const now = useNow(live);
  const [waited, setWaited] = useState(!LIVE_URL);
  useEffect(() => {
    if (!unserved) loadOrigin(id).then((o) => setSrc(o.src), () => setSrc("failed"));
    const wait = setTimeout(() => setWaited(true), LIVE_WAIT_MS);
    return () => clearTimeout(wait);
  }, []);
  const settled = waited || (live !== null && live.status !== "connecting");

  const view = live?.view ?? null, minute = now && Math.floor(now.getTime() / 60_000);
  const rows = useMemo(() => {
    if (!src || src === "failed" || !now || !settled) return null;
    // As the board, a train 511 still has here stays a little past its minute: it may be boarding.
    return liveBoard(boardAt(src, id, now, 0, 90, LATE_SLACK), view, now).filter((r) => r.status !== "departed");
  }, [src, minute, view, settled]);
  const shown = rows && WAYS.map((w) => {
    const way = rows.filter((r) => r.direction === w.id), next = way.filter((r) => r.status !== "cancelled").slice(0, EACH_WAY);
    // The kit's row can't say "cancelled" (#299), so a train a rider might be waiting for is named under the rows instead.
    const last = next.length < EACH_WAY ? Infinity : next.at(-1)!.departsAt;
    return { ...w, rows: next, cancelled: way.filter((r) => r.status === "cancelled" && r.departsAt >= now!.getTime() && r.departsAt <= last) };
  });
  const anyLive = shown?.some((w) => [...w.rows, ...w.cancelled].some((r) => r.provenance !== "schedule")) ?? false;
  const alerts = settled && view ? stationNotices(view.alerts, id) : [];
  const from = live ? alertsFrom(live, now) : "";

  return (
    <>
      {unserved ? null : (
        <p className={d.plan}>
          <Button size="sm" href={`/plan?from=${id}`}>Plan from here</Button>
          <Button size="sm" variant="secondary" href={`/plan?to=${id}`}>Plan to here</Button>
        </p>
      )}
      {alerts.length ? (
        <ul className={d.alerts} aria-label="Alerts">
          {alerts.map((a) => (
            <li key={a.id}>
              <AlertCard severity={a.severity} label={alertTopic(a)} title={a.title} body={a.body} impact={a.impact} href={a.href}
                when={[whereLabel(a, name), a.endsAt && `Through ${DAY.format(new Date(a.endsAt))}`, from].filter(Boolean).join(" · ")} />
            </li>
          ))}
        </ul>
      ) : null}
      <section className={s.section} aria-labelledby="pane-departures">
        <div className={d.top}>
          <h3 id="pane-departures" className="ct-text-heading">Departures</h3>
          {unserved || src === "failed" ? null : <PageSources of="board" live={live} used={anyLive} tight />}
          <a className={`ct-more ${d.board}`} href={file.href}>Full board</a>
        </div>
        {unserved ? (
          <div><p className={d.none}>{empty.nb.title}</p><p className={d.why}>{empty.nb.body}</p></div>
        ) : src === "failed" ? (
          <p role="status">Station details need a connection the first time.</p>
        ) : !shown ? (
          <Skeleton variant="row" count={EACH_WAY} />
        ) : shown.map((w) => (
          <div key={w.id} className={d.way}>
            <h4 id={`pane-${w.id}`} className={`ct-text-label ${d.label}`}>{w.label}</h4>
            {w.rows.length ? (
              <ul className={s.card} aria-labelledby={`pane-${w.id}`}>
                {w.rows.map((r) => (
                  <Row key={`${r.train}-${r.departs}`} carryKey={`pane-${w.id}-${r.train}-${r.departs}`}>
                    <DepartureRow train={r.train} service={svc(r.service)} departs={r.departs} destination={name(r.destination)} delayMinutes={r.delayMinutes}
                      boarding={r.status === "boarding"} minutesUntil={minutesUntil(r, now!)} direction={w.id} href={`/ride/${r.train}`} />
                  </Row>
                ))}
              </ul>
            ) : w.cancelled.length ? <p className={d.none}>No {w.label.toLowerCase()} trains are running in the next 90 minutes</p>
              : <div><p className={d.none}>{empty[w.id].title}</p><p className={d.why}>{empty[w.id].body}</p></div>}
            {w.cancelled.length ? (
              <p className={d.why}>
                Cancelled: {w.cancelled.map((r, i) => <span key={`${r.train}-${r.departs}`}>{i ? ", " : ""}train <span className={d.figure}>{r.train}</span> at <span className={d.figure}>{formatClock(r.departs)}</span></span>)}.
              </p>
            ) : null}
          </div>
        ))}
        {shown ? (
          // The board's own words (islands/StationBoardIsland.tsx): keep the two the same.
          <Provenance
            source={anyLive ? (live!.source === "replay" ? "illustrative" : undefined) : "schedule"}
            detail={anyLive
              ? live!.cached ? "Times are the published timetable; delays and boarding are this device's last copy from 511, not current."
                : live!.source === "replay" ? "Times are the published timetable; delays and boarding are a replayed 511 recording, on its clock."
                : "Times are the published timetable; delays and boarding are from 511."
              : rows!.length ? "No live data for these trains right now." : undefined}
          />
        ) : null}
      </section>
    </>
  );
}
