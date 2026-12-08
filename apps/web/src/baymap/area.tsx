// The Area mode: the pane of a snapped station, /map/<station>/, in the canvas's order (AreaBody): its header, then the
// picked train, notices, Caltrain from here, Change here (the connecting systems' next departures, ./ConnectionsLive
// drawn by ./pane/ChangeHere), Caltrain trains near the station, buses and shuttles within 350 m, the links and the way
// along the line, and On the map with the systems as chips. /map/<station>/ ships it in its first script
// (BayMapArea); the other map pages load it after hydration (./modes.ts). What only the Area pane shows belongs here
// or in a part only this file imports; what the Bay's first paint needs too belongs in the core (islands/BayMap.tsx,
// ./pane). Everything here renders on the server too: without script the lists and links are in the HTML.
import type { Connection } from "@caltrip/data";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { Button, ConnectionCard, DepartureRow, Provenance, SystemRow } from "@caltrip/ui";
import { useState, type ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, type MapDeparture, type MapStation, type MapVehicle } from "../map/model";
import { minutesUntil } from "../map/timetable";
import { shortcutPath } from "./camera";
import { ConnectionsLive, NO_LIVE_TIMES, type ConnectionsLiveProps, type Timetables } from "./ConnectionsLive";
import { changeFor } from "./labels";
import { SYSTEMS_HEADING, type AreaMode } from "./modes";
import type { Picked } from "./selection";
import { untilTimetable, type TimetableWait } from "./sheets";
import { ChangeHere } from "./pane/ChangeHere";
import { PickedCard, type NextStop } from "./pane/Picked";
import { ShowUsual } from "./pane/Usual";
import { isUsual, type SystemsOn } from "./systems";
import { panePart } from "./pane/part";
import { CALTRAIN_OFF_LIST, TrainList } from "./pane/TrainsNow";
import s from "./BayMap.module.css";
import a from "./pane/area.module.css";
import pane from "./pane/pane.module.css";

export function areaHeader(station: MapStation, systems: SystemId[]) {
  const facts = [
    `Zone ${station.zone}`,
    station.express ? "Express stop" : null,
    station.days === "weekends" ? "Weekends only" : station.days === "weekdays" ? "Weekdays only" : null,
    systems.length ? changeFor(systems) : null,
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
  /** Each system's 511 operator ids: a connection card's timetable link goes to the system its operator is read into. */
  operators: SystemOperators;
  trains: MapVehicle[];
  picked: Picked;
  onPick(id: string | null): void;
  board: MapDeparture[] | null;
  connections: Connection[];
  notices: string[];
  corridor: Corridor;
  now: number;
  /** The connecting systems' next departures, from the live service's view (./ConnectionsLive renders them here). */
  live?: Omit<ConnectionsLiveProps, "timetables">;
  next?: NextStop | null;
  /** How the picked Caltrain train has run lately (#205): the block the picked card carries. */
  timeliness?: ReactNode;
  /** The system switches (the chips after the pane), so they can be reached while snapped. */
  systemsOn: SystemsOn;
  /** Systems with no lines in this week's data: their chips are disabled. */
  empty: SystemId[];
  onSystem(id: SystemId, on: boolean): void;
  onUsual(): void;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  feedOf?: (system: SystemId) => string;
  lineOf?: (id: string) => { name: string; color: string } | undefined;
  /** The timetable isn't here yet, or couldn't load: a list with nothing in it says that, not that nothing is there. */
  timetable?: TimetableWait;
  /** Caltrain's switch (default on): off, the near list says so, as the Bay's does. */
  caltrainOn?: boolean;
};

/** Where the Caltrain departures' times come from: always the published timetable; delays and tracks say their source. */
function boardNote(rows: MapDeparture[]): { source: "schedule" | "illustrative"; detail?: string } {
  if (rows.some((d) => d.provenance === "illustrative")) return { source: "illustrative", detail: "Times are the published timetable; delays and tracks are fixture values." };
  if (rows.some((d) => d.provenance === "live")) return { source: "schedule", detail: "Delays and tracks are live from 511." };
  return { source: "schedule" };
}

/** Each system's 511 operator ids, from the network file (`systems[].operators`). */
export type SystemOperators = Partial<Record<SystemId, string[]>>;

/**
 * A rail or light rail card's system, for Change here, by 511's operator id on the card (#240): never by the agency's
 * name, which can be renamed. Null for a bus or shuttle, or a card whose operator no system is read from.
 */
function systemOf(c: Connection, operators: SystemOperators): SystemId | null {
  if (c.kind === "bus" || !c.operator) return null;
  const found = (Object.keys(operators) as SystemId[]).find((id) => id !== "caltrain" && operators[id]?.includes(c.operator!));
  return found ?? null;
}

/**
 * Each connecting system's published timetables, from its cards' links: "BART timetable"; regional rail by agency,
 * "ACE timetable", "Capitol Corridor timetable". A card without a link gives none; nothing here is made up.
 */
export function timetablesOf(connections: Connection[], systems: SystemId[], operators: SystemOperators): Timetables {
  const out: Timetables = {};
  for (const c of connections) {
    const id = systemOf(c, operators);
    if (!id || !c.href || !systems.includes(id)) continue;
    const label = `${id === "rail" ? c.agency : SYSTEM_NAME[id]} timetable`;
    const list = (out[id] ??= []);
    if (!list.some((t) => t.label === label)) list.push({ label, href: c.href });
  }
  return out;
}

export function AreaSheet(p: AreaSheetProps) {
  const [openCard, setOpenCard] = useState<number | null>(null);
  const st = p.station;
  const i = p.corridor.stations.findIndex((x) => x.id === st.id);
  const [before, after] = [p.corridor.stations[i - 1], p.corridor.stations[i + 1]];
  const near = trainsNear(p.corridor, st.id, p.trains);
  // Rail and light rail are under Change here (every station with one connects to its system); buses stay as cards.
  const buses = p.connections.filter((c) => c.kind === "bus");
  const timetables = timetablesOf(p.connections, p.systems, p.operators);
  const illustrative = buses.some((c) => c.provenance === "illustrative");
  const rows = (p.board ?? []).filter((d) => d.status !== "departed").slice(0, 4);
  const note = boardNote(rows);
  return (
    <>
      <PickedCard picked={p.picked} corridor={p.corridor} now={p.now} onClose={() => p.onPick(null)} next={p.next} timeliness={p.timeliness} reduced={p.reduced} stationName={p.stationName} feedOf={p.feedOf} lineOf={p.lineOf} />
      {p.notices.map((n) => <p key={n} className={cx(s.notice, a.notice)}>{n}</p>)}
      <section className={pane.sec} aria-labelledby="area-caltrain">
        {/* Where focus goes when a pick with no row here is let go (islands/BayMap.tsx › onPick). */}
        <h3 id="area-caltrain" className={cx(pane.label, s.focusTarget, "ct-text-label")} tabIndex={-1} data-after-pick="">Caltrain from here</h3>
        {p.board === null ? (
          <p className={pane.empty}>{untilTimetable("Departures", p.timetable === "failed")}</p>
        ) : rows.length ? (
          <>
            <ul className={pane.trains}>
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
            <Provenance className={pane.after} source={note.source} detail={note.detail} />
          </>
        ) : (
          <p className={pane.empty}>No more Caltrain departures in the next hour.</p>
        )}
      </section>
      {p.systems.length ? (
        <section className={pane.sec} aria-labelledby="area-change" data-connecting="">
          <h3 id="area-change" className={cx(pane.label, "ct-text-label")}>Change here</h3>
          {/* With script, each system's next departures (ConnectionsLive); without it, the systems and what they need. */}
          <div className={p.live ? "ct-nojs-only" : undefined}>
            <ChangeHere systems={p.systems.map((id) => ({ id, name: SYSTEM_NAME[id], source: p.live ? "Live departures need script" : NO_LIVE_TIMES, rows: [], timetables: timetables[id] }))} />
          </div>
          {p.live ? <div className="ct-js-only"><ConnectionsLive {...p.live} timetables={timetables} /></div> : null}
        </section>
      ) : null}
      <section className={pane.sec} aria-labelledby="area-near">
        <h3 id="area-near" className={cx(pane.label, "ct-text-label")}>Caltrain trains near {st.name}</h3>
        {p.caltrainOn === false ? (
          <p className={pane.empty}>{CALTRAIN_OFF_LIST}</p>
        ) : near.length ? (
          <TrainList corridor={p.corridor} trains={near} picked={p.picked} onPick={p.onPick} now={p.now} direction />
        ) : (
          <p className={pane.empty}>{p.timetable ? untilTimetable("Train positions", p.timetable === "failed") : "No Caltrain trains between the next stations right now."}</p>
        )}
      </section>
      <section className={pane.sec} aria-labelledby="area-buses">
        <h3 id="area-buses" className={cx(pane.label, "ct-text-label")}>Buses and shuttles within 350 m</h3>
        {buses.length ? (
          <ul className={a.cards}>
            {buses.map((c, k) => (
              <li key={`${c.agency}-${c.name}-${k}`}>
                <ConnectionCard
                  agency={c.abbr ?? c.agency}
                  name={c.days && c.days !== "daily" ? `${c.name}, ${c.days}` : c.name}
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
          <p className={pane.empty}>No bus or shuttle stops within 350 m of this station.</p>
        )}
        {illustrative ? (
          <Provenance className={pane.after} source="illustrative" detail="Next departures for connections here are fixture values. Routes are from each agency’s published timetable on 511." />
        ) : (
          <Provenance className={pane.after} source="schedule" detail="Routes stopping within 350 m, from each agency’s timetable on 511. Bus times aren’t shown." />
        )}
      </section>
      <div className={pane.sec}>
        <div className={a.links}>
          <Button variant="secondary" size="sm" href={shortcutPath("station", st.id)}>Platforms and departures</Button>
          <Button variant="secondary" size="sm" href={`/stations/${st.id}`}>Station page</Button>
        </div>
        <nav className={a.along} aria-label="Along the line">
          {before ? <a href={shortcutPath("area", before.id)}>{arrowLeft}<span className="ct-sr">Towards San Francisco: </span>{before.name}</a> : <span />}
          {after ? <a href={shortcutPath("area", after.id)}><span className="ct-sr">Towards Gilroy: </span>{after.name}{arrowRight}</a> : <span />}
        </nav>
      </div>
      <section className={pane.sec} aria-labelledby={SYSTEMS_HEADING.area}>
        <h3 id={SYSTEMS_HEADING.area} className={cx(pane.label, s.focusTarget, "ct-text-label")} tabIndex={-1}>On the map</h3>
        <div className={cx(s.chipWrap, "ct-js-only")} role="group" aria-label="Systems">
          {SYSTEMS.map((id) => (
            <SystemRow key={id} variant="chip" system={id} name={SYSTEM_NAME[id]} on={p.systemsOn[id] && !p.empty.includes(id)} disabled={p.empty.includes(id)} onChange={(on) => p.onSystem(id, on)} />
          ))}
        </div>
        {isUsual(p.systemsOn) ? null : <ShowUsual onClick={p.onUsual} />}
      </section>
    </>
  );
}

/** The Area mode, as the island takes it (./modes.ts). */
export const area: AreaMode = { AreaSheet, areaHeader, pane: panePart };
