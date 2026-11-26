// The new map's sheet: the Bay's (the picked train, the systems, Caltrain's trains now, a key to the trains and one to
// the stations, the 30 stations) and a snapped station's Area. Everything here renders on the server too: the lists
// and links are the map without script, and the trains list is how a keyboard or screen reader picks a train.
import type { Connection } from "@caltrip/data";
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { ConnectionCard, ConnectionMark, DepartureRow, MarkKey, Provenance, SystemRow, TrainChip, TrainMark } from "@caltrip/ui";
import { useState, type ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, SERVICE_NAME, type MapDeparture, type MapStation, type MapVehicle } from "../map/model";
import { formatWhen, minutesUntil } from "../map/timetable";
import { positionsNote, type PositionSource } from "../lib/positions";
import { shortcutPath } from "./camera";
import { connectsTo } from "./labels";
import type { Picked } from "./selection";
import type { SystemsOn } from "./systems";
import { NO_LIVE_TIMES } from "./ConnectionsLive";
import { howKnown, NO_LIVE_DATA, otherTrainSaid, systemNote as liveNote, trainSaid, whereIs } from "./words";
import s from "./BayMap.module.css";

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

export function bayHeader(clock: number | null) {
  return { title: "Trains on the Bay now", meta: clock === null ? untilTimetable("Train positions") : formatWhen(new Date(clock)) };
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

/** North to south, as the line runs. */
const inLineOrder = (corridor: Corridor, trains: MapVehicle[]) => [...trains].sort((a, b) => corridor.measureOf(a) - corridor.measureOf(b) || a.train - b.train);

/** What the next stop of a picked train is, when it is known: its expected time, delay, and where that came from. */
export type NextStop = { station: string; at: string; delayMinutes?: number; source: string };

/** The train the rider picked: what and where it is, its next stop, how its place is known, and ways on and out. */
export function PickedCard({ picked, corridor, now, onClose, next, reduced, stationName, feedOf }: {
  picked: Picked;
  corridor: Corridor;
  now: number;
  onClose(): void;
  next?: NextStop | null;
  /** Reduced motion: nothing pulses, so the heading says "Following". */
  reduced?: boolean;
  /** Any system's station name by its network id, for another system's train. */
  stationName?: (id: string) => string | undefined;
  /** Which feed a system's trains come from ("511", "bart"). */
  feedOf?: (system: SystemId) => string;
}) {
  if (picked.kind === "none") return null;
  const following = reduced ? "Following " : "";
  if (picked.kind === "other") {
    const v = picked.vehicle;
    return (
      <section className={s.picked} aria-label="The train you picked">
        <h3 className={cx(s.pickedTitle, "ct-text-heading")}>{reduced ? `Following a ${SYSTEM_NAME[v.system]} train` : `${SYSTEM_NAME[v.system]} train`}</h3>
        <p className={s.pickedWhere} data-said="">{otherTrainSaid(v, stationName ?? (() => undefined), feedOf?.(v.system) ?? "511", now)}</p>
        <div className={s.pickedActions}>
          <button type="button" className={s.pickedClose} onClick={onClose}>Stop following this train</button>
        </div>
      </section>
    );
  }
  const id = picked.kind === "train" ? String(picked.train.train) : picked.id;
  const close = (
    <button type="button" className={s.pickedClose} onClick={onClose}>
      {id.includes(":") ? "Stop following this train" : `Stop following the ${id}`}
    </button>
  );
  if (picked.kind === "missing") {
    return (
      <section className={s.picked} aria-label="The train you picked">
        <p className={s.pickedWhere}>{id.includes(":") ? "That train isn't on the map right now." : `Train ${id} isn't on the line right now.`}</p>
        <div className={s.pickedActions}>{close}</div>
      </section>
    );
  }
  const t = picked.train;
  return (
    <section className={s.picked} aria-label="The train you picked">
      <div className={s.pickedHead}>
        <TrainChip number={t.train} service={chipService(t.service)} signal />
        <h3 className={cx(s.pickedTitle, "ct-text-heading")}>
          {following}{t.direction === "nb" ? "Northbound" : "Southbound"} {SERVICE_NAME[t.service]}
        </h3>
      </div>
      <p className={s.pickedWhere}>
        {whereIs(corridor, t)}, <span className={s.pickedKnown}>{howKnown(t, now)}</span>
      </p>
      {next ? (
        <p className={s.pickedNext}>
          Next stop {next.station} at <span className={s.mono}>{next.at}</span>
          {next.delayMinutes && next.delayMinutes > 0 ? <> · <span className={s.late}>{next.delayMinutes} min late</span></>
            : next.delayMinutes && next.delayMinutes < 0 ? ` · ${-next.delayMinutes} min early`
            : next.delayMinutes === 0 ? " · on time" : null}
          <span className={s.pickedKnown}> · {next.source}</span>
        </p>
      ) : null}
      <div className={s.pickedActions}>
        <a className={s.actionLink} href={`/ride/${t.train}`}>Ride the {t.train}</a>
        {close}
      </div>
    </section>
  );
}

/** Caltrain's trains as buttons, in line order: choosing one picks it. The keyboard's way to pick a train. */
function TrainsNow({ corridor, trains, picked, onPick, now, empty }: { corridor: Corridor; trains: MapVehicle[]; picked: Picked; onPick(id: string | null): void; now: number; empty: string }) {
  const pickedId = picked.kind === "train" ? picked.train.train : null;
  if (!trains.length) return <p className={s.empty}>{empty}</p>;
  return (
    <ul className={s.trains}>
      {inLineOrder(corridor, trains).map((t) => {
        const on = t.train === pickedId;
        return (
          <li key={t.train}>
            <button type="button" className={cx(s.trainButton, on && s.trainPicked)} aria-pressed={on} onClick={() => onPick(on ? null : String(t.train))}>
              <span className={s.trainChip} aria-hidden="true"><TrainChip number={t.train} service={chipService(t.service)} size="sm" /></span>
              <span className={s.trainWords} data-said="">{trainSaid(corridor, t, now)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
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
      {/* Switches need script; without it the preview shows the systems that are on at first. */}
      <section className={cx(s.section, "ct-js-only")} aria-labelledby="bay-systems">
        <h3 id="bay-systems" className={cx(s.sectionTitle, "ct-text-label")}>Systems</h3>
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
      <section className={s.section} aria-labelledby="bay-trains" data-trains="">
        <h3 id="bay-trains" className={cx(s.sectionTitle, "ct-text-label")}>Caltrain trains now</h3>
        {p.systems.caltrain ? (
          <TrainsNow corridor={p.corridor} trains={p.trains} picked={p.picked} onPick={p.onPick} now={p.now} empty="No Caltrain trains on the line right now." />
        ) : (
          <p className={s.empty}>Caltrain is switched off above.</p>
        )}
        <Provenance source={note.source} detail={note.detail} />
      </section>
      <div className={cx(s.section, s.keys)}>
        <MarkKey
          title="Train key"
          items={[
            { mark: <TrainChip number="522" service="express" size="sm" />, label: "Express" },
            { mark: <TrainChip number="424" service="limited" size="sm" />, label: "Limited" },
            { mark: <TrainChip number="152" service="local" size="sm" />, label: "Local" },
            { mark: <TrainMark state="reported" />, label: "Reported by 511", detail: "one ring when a report comes" },
            { mark: <TrainMark state="ageing" />, label: "Report getting old", detail: "the halo grows as the report ages" },
            { mark: <TrainMark state="estimated" />, label: "Estimated from stop times", detail: "BART's or 511's; no hard edge" },
            { mark: <TrainMark state="timetable" />, label: "From the timetable", detail: "hollow" },
            { mark: <TrainMark state="picked" />, label: "The train you picked" },
          ]}
        />
        <MarkKey
          title="Station key"
          items={[
            { mark: <ConnectionMark size={24} />, label: "Stop" },
            { mark: <ConnectionMark size={24} express />, label: "Express stop" },
            { mark: <ConnectionMark size={24} systems={["bart"]} />, label: "Change here", detail: "one other system" },
            { mark: <ConnectionMark size={24} systems={["bart", "vta", "muni"]} />, label: "Change here", detail: "several systems" },
          ]}
        />
      </div>
      <nav className={s.section} aria-labelledby="bay-stations" data-stations="">
        <h3 id="bay-stations" className={cx(s.sectionTitle, "ct-text-label")}>Stations, San Francisco to Gilroy</h3>
        <ol className={s.stations}>
          {p.stations.map((st) => {
            const systems = p.interchanges[st.id] ?? [];
            return (
              <li key={st.id}>
                <a href={shortcutPath("area", st.id)} className={s.stationLink}>
                  <ConnectionMark systems={systems} express={st.express} size={26} />
                  <span className={s.stationText}>
                    <span className={cx(s.stationName, st.express && s.stationExpress)}>{st.name}</span>
                    {st.express ? <span className={s.expressTag}>Express</span> : null}
                    {systems.length || st.days !== "daily" ? (
                      <span className={s.stationSub}>
                        {[systems.length ? connectsTo(systems) : "", st.days === "weekends" ? "weekends" : st.days === "weekdays" ? "weekdays" : ""].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </nav>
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
        <TrainsNow corridor={p.corridor} trains={near} picked={p.picked} onPick={p.onPick} now={p.now} empty="No Caltrain trains between the next stations right now." />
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
