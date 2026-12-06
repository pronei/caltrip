// The Area mode: the pane of a snapped station, /map/<station>/ (its header, then the picked train, Change here with
// the connecting systems' next departures from ./ConnectionsLive, Caltrain from here, the connections within 350 m).
// /map/<station>/ ships it in its first script (BayMapArea); the other map pages load it after hydration
// (./modes.ts). What only the Area pane shows belongs here or in a part only this file imports; what the Bay's first
// paint needs too belongs in the core (islands/BayMap.tsx, ./pane). Everything here renders on the server too.
import type { Connection } from "@caltrip/data";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { ConnectionCard, DepartureRow, Provenance } from "@caltrip/ui";
import { useState, type ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, type MapDeparture, type MapStation, type MapVehicle } from "../map/model";
import { minutesUntil } from "../map/timetable";
import { shortcutPath } from "./camera";
import { ConnectionsLive, NO_LIVE_TIMES } from "./ConnectionsLive";
import { connectsTo } from "./labels";
import { SYSTEMS_HEADING, type AreaMode } from "./modes";
import type { Picked } from "./selection";
import { untilTimetable } from "./sheets";
import { PickedCard, type NextStop } from "./pane/Picked";
import { TrainList } from "./pane/TrainsNow";
import s from "./BayMap.module.css";

export function areaHeader(station: MapStation, systems: SystemId[]) {
  const facts = [
    `Zone ${station.zone}`,
    station.express ? "Express stop" : null,
    station.days === "weekends" ? "Weekends only" : station.days === "weekdays" ? "Weekdays only" : null,
    systems.length ? `change for ${connectsTo(systems)}` : null,
  ].filter(Boolean);
  return { title: station.name, meta: facts.join(" · ") };
}

/** Trains between a station's two neighbours: the ones the Area shows round it. */
export function trainsNear(corridor: Corridor, stationId: string, trains: MapVehicle[]): MapVehicle[] {
  const st = corridor.station(stationId);
  if (!st) return [];
  const around = corridor.neighbours(stationId);
  const lo = Math.min(st.measure, ...around.map((n) => n.measure)), hi = Math.max(st.measure, ...around.map((n) => n.measure));
  return trains.filter((t) => {
    const m = corridor.measureOf(t);
    return m >= lo && m <= hi;
  });
}

const arrowLeft = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;
const arrowRight = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export type AreaSheetProps = {
  station: MapStation;
  systems: SystemId[];
  trains: MapVehicle[];
  picked: Picked;
  onPick(id: string | null): void;
  board: MapDeparture[] | null;
  connections: Connection[];
  notices: string[];
  corridor: Corridor;
  now: number;
  /** The connecting systems' next departures (ConnectionsLive). */
  live?: ReactNode;
  next?: NextStop | null;
  /** The system switches, so they can be reached while snapped. */
  switches?: ReactNode;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  feedOf?: (system: SystemId) => string;
};

export function AreaSheet(p: AreaSheetProps) {
  const [openCard, setOpenCard] = useState<number | null>(null);
  const st = p.station;
  const i = p.corridor.stations.findIndex((x) => x.id === st.id);
  const [before, after] = [p.corridor.stations[i - 1], p.corridor.stations[i + 1]];
  const near = trainsNear(p.corridor, st.id, p.trains);
  const illustrative = p.connections.some((c) => c.provenance === "illustrative");
  const rows = (p.board ?? []).filter((d) => d.status !== "departed").slice(0, 4);
  return (
    <>
      <PickedCard picked={p.picked} corridor={p.corridor} now={p.now} onClose={() => p.onPick(null)} next={p.next} reduced={p.reduced} stationName={p.stationName} feedOf={p.feedOf} />
      {p.notices.map((n) => <p key={n} className={s.notice}>{n}</p>)}
      {p.systems.length ? (
        <section className={s.section} aria-labelledby="area-change" data-connecting="">
          <h3 id="area-change" className={cx(s.sectionTitle, "ct-text-label")}>Change here</h3>
          {/* With script, each system's next departures (ConnectionsLive); without it, the systems and what they need. */}
          <ul className={cx(s.connecting, p.live ? "ct-nojs-only" : undefined)}>
            {p.systems.map((id) => (
              <li key={id} className={s.connectingRow}>
                <span className={cx(s.swatch, s[`swatch_${id}`])} aria-hidden="true" />
                <span>
                  <span className={s.connectingName}>{SYSTEM_NAME[id]}</span>
                  <span className={s.connectingNote}>{p.live ? "Live departures need script" : NO_LIVE_TIMES}</span>
                </span>
              </li>
            ))}
          </ul>
          {p.live ? <div className="ct-js-only">{p.live}</div> : null}
        </section>
      ) : null}
      <section className={s.section} aria-labelledby="area-caltrain">
        <h3 id="area-caltrain" className={cx(s.sectionTitle, "ct-text-label")}>Caltrain from here</h3>
        {p.board === null ? (
          <p className={s.empty}>{untilTimetable("Departures")}</p>
        ) : rows.length ? (
          <ul className={s.rows}>
            {rows.map((d) => (
              <li key={d.train}>
                <DepartureRow
                  train={d.train}
                  service={chipService(d.service)}
                  departs={d.departs}
                  delayMinutes={d.delayMinutes}
                  track={d.track}
                  trackChangedFrom={d.trackChangedFrom}
                  boarding={d.status === "boarding"}
                  destination={d.destination}
                  minutesUntil={minutesUntil(d, new Date(p.now))}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.empty}>No more Caltrain departures in the next hour.</p>
        )}
        <h4 className={cx(s.subTitle, "ct-text-label")}>Trains nearby</h4>
        {near.length ? (
          <TrainList corridor={p.corridor} trains={near} picked={p.picked} onPick={p.onPick} now={p.now} />
        ) : (
          <p className={s.empty}>No Caltrain trains between the next stations right now.</p>
        )}
        <div className={s.actions}>
          <a className={s.actionLink} href={shortcutPath("station", st.id)}>Platforms and departures</a>
          <a className={s.actionLink} href={`/stations/${st.id}`}>Station page</a>
        </div>
        <nav className={s.along} aria-label="Along the line">
          {before ? <a href={shortcutPath("area", before.id)} aria-label={`Previous station towards San Francisco: ${before.name}`}>{arrowLeft}{before.name}</a> : <span />}
          {after ? <a href={shortcutPath("area", after.id)} aria-label={`Next station towards Gilroy: ${after.name}`}>{after.name}{arrowRight}</a> : <span />}
        </nav>
      </section>
      <section className={s.section} aria-labelledby="area-buses">
        <h3 id="area-buses" className={cx(s.sectionTitle, "ct-text-label")}>Connections within 350 m</h3>
        {p.connections.length ? (
          <ul className={s.cards}>
            {p.connections.map((c, k) => (
              <li key={`${c.agency}-${c.name}-${k}`}>
                <ConnectionCard
                  agency={c.abbr ?? c.agency}
                  name={c.name}
                  summary={c.summary}
                  directions={c.directions}
                  note={c.fareNote}
                  href={c.href}
                  linkLabel={`${c.agency} timetables`}
                  open={openCard === k}
                  onToggle={() => setOpenCard((o) => (o === k ? null : k))}
                  headingLevel={4}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.empty}>No other transit stops within 350 m of this station.</p>
        )}
        {illustrative ? (
          <Provenance source="illustrative" detail="Next departures for connections here are fixture values. Routes are from each agency's published timetable on 511." />
        ) : (
          <Provenance source="schedule" detail="Routes stopping within 350 m, from each agency's timetable on 511. Their departure times are not shown yet." />
        )}
      </section>
      {p.switches ? (
        <section className={s.section} aria-labelledby={SYSTEMS_HEADING.area}>
          <h3 id={SYSTEMS_HEADING.area} className={cx(s.sectionTitle, s.focusTarget, "ct-text-label")} tabIndex={-1}>Systems on the map</h3>
          {p.switches}
        </section>
      ) : null}
    </>
  );
}

/** The Area mode, as the island takes it (./modes.ts). */
export const area: AreaMode = { AreaSheet, areaHeader, ConnectionsLive };
