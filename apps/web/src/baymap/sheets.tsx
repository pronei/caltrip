// The new map's sheet: the Bay's (the picked train, Caltrain's trains now with the one key, On the map, the stations;
// its parts are in ./pane) and a snapped station's Area. Everything here renders on the server too: the lists and
// links are the map without script, and the trains list is how a keyboard or screen reader picks a train.
import type { Connection } from "@caltrip/data";
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { ConnectionCard, DepartureRow, MarkKey, Provenance, SystemRow, TrainMark, type MarkKeyItem } from "@caltrip/ui";
import { useState, type ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, type MapDeparture, type MapStation, type MapVehicle } from "../map/model";
import { minutesUntil } from "../map/timetable";
import { positionsNote, type PositionSource } from "../lib/positions";
import { shortcutPath } from "./camera";
import { connectsTo } from "./labels";
import type { Picked } from "./selection";
import type { SystemsOn } from "./systems";
import { NO_LIVE_TIMES } from "./ConnectionsLive";
import { NO_LIVE_DATA, systemNote as liveNote } from "./words";
import { PickedCard, type NextStop } from "./pane/Picked";
import { Stations } from "./pane/Stations";
import { TrainList, TrainsNow } from "./pane/TrainsNow";
import s from "./BayMap.module.css";
import pane from "./pane/pane.module.css";

/** Where the trains' positions came from, for the Provenance line under the trains. */
export type PositionsNote = { source: "schedule" | "live" | "illustrative"; detail: string };

/** Before the timetable arrives: "Loading…" where script runs; without script, what needs it and where the times are. */
export function untilTimetable(what: string): ReactNode {
  return (
    <>
      <span className="ct-js-only">Loading the timetable…</span>
      <span className="ct-nojs-only">{what} need script. The <a href="/timetable">timetable</a> has every train.</span>
    </>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "short", day: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });

/** "Trains on the Bay now" over "Tuesday, Dec 1 · 5:57 PM", on the line's clock. */
export function bayHeader(clock: number | null) {
  return {
    title: "Trains on the Bay now",
    meta: clock === null ? untilTimetable("Train positions") : <>{DAY.format(clock)} · <span className={s.mono}>{CLOCK.format(clock)}</span></>,
  };
}

export function areaHeader(station: MapStation, systems: SystemId[]) {
  const facts = [
    `Zone ${station.zone}`,
    station.express ? "Express stop" : null,
    station.days === "weekends" ? "Weekends only" : station.days === "weekdays" ? "Weekdays only" : null,
    systems.length ? `change for ${connectsTo(systems)}` : null,
  ].filter(Boolean);
  return { title: station.name, meta: facts.join(" · ") };
}

/** What a row says about a system's trains: the network view's row when there is one; Caltrain's from its list otherwise. */
function systemNote(id: SystemId, empty: boolean, caltrain: { count: number; note: string; fromTimetable?: number }, status?: NetworkSystemStatus, replay?: boolean): string {
  if (empty) return "Not in this week's data";
  if (status && id === "caltrain") {
    // The list and the map also keep the trains only the timetable places: count them, and say so.
    const fromTimetable = caltrain.fromTimetable ?? 0;
    const placed = caltrain.count - fromTimetable;
    if (placed > 0) return [liveNote({ ...status, vehicles: caltrain.count }, replay), fromTimetable ? `${fromTimetable} from the timetable` : ""].filter(Boolean).join(" · ");
  } else if (status) return liveNote(status, replay);
  if (id === "caltrain") return `${caltrain.count} ${caltrain.count === 1 ? "train" : "trains"} · ${caltrain.note}`;
  return NO_LIVE_DATA;
}

/** The one key, about freshness, for every system: the halo is a report's age, in time. */
const FRESHNESS: MarkKeyItem[] = [
  { mark: <TrainMark state="reported" />, label: "Just reported", detail: "in the last 90 seconds" },
  { mark: <TrainMark state="ageing" />, label: "Report getting old", detail: "the halo widens with its age, to 3 minutes" },
  { mark: <TrainMark state="estimated" />, label: "Estimated from stop times" },
  { mark: <TrainMark state="timetable" />, label: "From the timetable", detail: "no report yet" },
];

const shortNote = (n: PositionsNote) => (n.source === "live" ? "positions from 511" : n.source === "illustrative" ? "illustrative positions" : "estimated from the timetable");

export function BaySheet(p: {
  systems: SystemsOn;
  onSystem(id: SystemId, on: boolean): void;
  empty: SystemId[];
  soloLines?: { name: string; color: string }[];
  trains: MapVehicle[];
  picked: Picked;
  onPick(id: string | null): void;
  stations: MapStation[];
  interchanges: Record<string, SystemId[]>;
  corridor: Corridor;
  now: number;
  source?: string | null;
  /** Overrides the note worked out from the trains (the scenario's words). */
  note?: PositionsNote;
  next?: NextStop | null;
  /** The network view's rows, one per system; absent with the vehicles stream or no live service. */
  status?: NetworkSystemStatus[];
  /** Caltrain's positions interval, from the network view. */
  everySeconds?: number;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  /** The traffic switch (M6), under the systems. */
  traffic?: ReactNode;
}) {
  const note = p.note ?? positionsNote(p.trains as PositionSource[], p.source, p.everySeconds);
  const row = (id: SystemId) => p.status?.find((x) => x.system === id);
  const feedOf = (id: SystemId) => row(id)?.feed ?? "511";
  return (
    <>
      <PickedCard picked={p.picked} corridor={p.corridor} now={p.now} onClose={() => p.onPick(null)} next={p.next} reduced={p.reduced} stationName={p.stationName} feedOf={feedOf} />
      <section className={pane.sec} aria-labelledby="bay-trains" data-trains="">
        <h3 id="bay-trains" className={cx(pane.label, "ct-text-label")}>Caltrain trains now</h3>
        <TrainsNow corridor={p.corridor} trains={p.trains} picked={p.picked} onPick={p.onPick} now={p.now} on={p.systems.caltrain} />
        {p.systems.caltrain ? <Provenance className={pane.after} source={note.source} detail={note.detail} /> : null}
        <MarkKey className={cx(pane.after, pane.key)} title="Train key, every system" items={FRESHNESS} />
      </section>
      {/* Switches need script; without it the preview shows the systems that are on at first. */}
      <section className={cx(pane.sec, "ct-js-only")} aria-labelledby="bay-systems">
        <h3 id="bay-systems" className={cx(pane.label, "ct-text-label")}>On the map</h3>
        <div className={s.systems}>
          {SYSTEMS.map((id) => {
            const empty = p.empty.includes(id);
            return (
              <SystemRow
                key={id}
                system={id}
                name={SYSTEM_NAME[id]}
                on={p.systems[id] && !empty}
                onChange={(on) => p.onSystem(id, on)}
                note={systemNote(id, empty, { count: p.trains.length, note: shortNote(note), fromTimetable: p.trains.filter((t) => t.provenance === "schedule").length }, p.status ? (row(id) ?? { system: id, feed: "511", positions: "none", asOf: null, stale: true, vehicles: 0 }) : undefined, p.source === "replay")}
                disabled={empty}
                lines={p.soloLines && p.systems[id] ? p.soloLines : undefined}
              />
            );
          })}
        </div>
        {p.traffic}
      </section>
      <Stations stations={p.stations} interchanges={p.interchanges} />
    </>
  );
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

export function AreaSheet(p: {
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
  /** The system switches, so they can be reached while snapped (on a phone they are also over the map). */
  switches?: ReactNode;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  feedOf?: (system: SystemId) => string;
}) {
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
        <section className={cx(s.section, s.areaSwitches)} aria-labelledby="area-systems">
          <h3 id="area-systems" className={cx(s.sectionTitle, "ct-text-label")}>Systems on the map</h3>
          {p.switches}
        </section>
      ) : null}
    </>
  );
}
