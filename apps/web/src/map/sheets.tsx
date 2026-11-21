// What the sheet says at each tier: the Line's trains and stations, an Area's connections, a Station's departures.
// The station lists and links are the accessible route through the map; each tier also lists its trains in words.
import type { Connection } from "@caltrip/data";
import { ConnectionCard, DepartureRow, Legend, Provenance, type PlatformPlanProps } from "@caltrip/ui";
import type { MouseEvent, ReactNode } from "react";
import { cardsFor } from "./connections";
import type { Corridor } from "./corridor";
import { describeTrain, trainsNear } from "./describe";
import { cx } from "./format";
import s from "./LiveMap.module.css";
import { chipService, type MapDeparture, type MapVehicle } from "./model";
import { BY_DIRECTION, PLANS } from "./plans";
import { formatWhen, minutesUntil } from "./timetable";
import { tierPath, type Tier } from "./tiers";
import type { StationView } from "@caltrip/data/live/browser";
import { stationNotices } from "../lib/alerts";
import { useLive } from "../lib/live";
import { SCENARIO } from "../lib/mode";

type Go = (tier: Tier, stationId?: string) => void;

/** A link that works as a link (new tab, no JavaScript) and snaps the map in place on a plain click. */
function MapLink({ tier, stationId, go, className, children, label }: { tier: Tier; stationId?: string; go: Go; className?: string; children: ReactNode; label?: string }) {
  return (
    <a
      href={tierPath(tier, stationId)}
      className={className}
      aria-label={label}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(tier, stationId);
      }}
    >
      {children}
    </a>
  );
}

function TrainList({ corridor, title, positions }: { corridor: Corridor; title: string; positions: MapVehicle[] }) {
  return (
    <div className="ct-sr">
      <h3>{title}</h3>
      {positions.length ? (
        <ul>
          {positions.map((p) => (
            <li key={p.train}>{describeTrain(corridor, p)}</li>
          ))}
        </ul>
      ) : (
        <p>No trains here right now.</p>
      )}
    </div>
  );
}

/**
 * Before the timetable arrives: "Loading the timetable…" where script runs. Without script it never arrives, so the
 * line says what needs script instead and points at the timetable, as Now's line card does (#132).
 */
function untilTimetable(what: string): ReactNode {
  return (
    <>
      <span className="ct-js-only">Loading the timetable…</span>
      <span className="ct-nojs-only">{what} need script. The <a href="/timetable">timetable</a> has every train.</span>
    </>
  );
}

// ── Line ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export function lineHeader(positions: MapVehicle[], clock: number | null) {
  return {
    title: clock === null ? "Trains on the line" : `${positions.length} ${positions.length === 1 ? "train" : "trains"} on the line`,
    meta: clock === null ? untilTimetable("Train positions") : formatWhen(new Date(clock)),
  };
}

/** What the positions are: timetable estimates, 511's, a replay's, or the scenario's illustrative layer. */
export type PositionsNote = { source: "schedule" | "live" | "illustrative"; detail: string };

export function LineSheet({ corridor, positions, go, note }: { corridor: Corridor; positions: MapVehicle[]; go: Go; note: PositionsNote }) {
  return (
    <>
      <div className={s.section}>
        <div className={s.keyRow}>
          <Legend items={[{ swatch: "express", label: "Express" }, { swatch: "limited", label: "Limited" }, { swatch: "local", label: "Local" }]} />
          <span className={s.stopKey} aria-hidden="true"><i /> Express stop</span>
        </div>
        <Provenance source={note.source} detail={note.detail} />
        <TrainList corridor={corridor} title="Trains and where they are" positions={positions} />
      </div>
      <nav className={s.section} aria-labelledby="map-stations">
        <h3 id="map-stations" className={cx(s.sectionTitle, "ct-text-label")}>Stations, San Francisco to Gilroy</h3>
        <ol className={s.stations}>
          {corridor.stations.map((st) => (
            <li key={st.id}>
              <MapLink tier="area" stationId={st.id} go={go} className={s.stationLink}>
                <span className={cx(s.stationDot, st.express && s.express)} aria-hidden="true" />
                <span>
                  <span className={s.stationName}>{st.name}</span>
                  {st.express ? <span className="ct-sr">, Express stop</span> : null}
                  {st.days !== "daily" ? <span className={s.stationNote}> · {st.days === "weekends" ? "weekends" : "weekdays"}</span> : null}
                </span>
              </MapLink>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

// ── Area ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export function areaHeader(corridor: Corridor, stationId: string) {
  const st = corridor.station(stationId);
  const facts = [`Zone ${st?.zone}`, st?.express ? "Express stop" : null, st?.days === "weekends" ? "Weekends only" : st?.days === "weekdays" ? "Weekdays only" : null].filter(Boolean);
  return { title: st?.name ?? stationId, meta: facts.join(" · ") };
}

const arrowLeft = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;
const arrowRight = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export function AreaSheet({ corridor, stationId, positions, connections, openCard, onToggleCard, go }: { corridor: Corridor; stationId: string; positions: MapVehicle[]; connections: Record<string, Connection[]>; openCard: string | null; onToggleCard: (key: string) => void; go: Go }) {
  const st = corridor.station(stationId);
  const cards = cardsFor(stationId, connections);
  const illustrative = cards.some((c) => c.provenance === "illustrative");
  const [before, after] = (() => {
    const i = corridor.stations.findIndex((x) => x.id === stationId);
    return [corridor.stations[i - 1], corridor.stations[i + 1]];
  })();
  return (
    <>
      <div className={s.section}>
        <div className={s.actions}>
          <MapLink tier="station" stationId={stationId} go={go} className={s.actionLink}>
            Platforms and departures
          </MapLink>
          <a className={s.actionLink} href={`/stations/${stationId}`}>Station page</a>
        </div>
        <nav className={s.along} aria-label="Along the line">
          {before ? <MapLink tier="area" stationId={before.id} go={go} label={`Previous station towards San Francisco: ${before.name}`}>{arrowLeft}{before.name}</MapLink> : <span />}
          {after ? <MapLink tier="area" stationId={after.id} go={go} label={`Next station towards Gilroy: ${after.name}`}>{after.name}{arrowRight}</MapLink> : <span />}
        </nav>
        <TrainList corridor={corridor} title={`Trains near ${st?.name}`} positions={trainsNear(corridor, stationId, positions)} />
      </div>
      <section className={s.section} aria-labelledby="map-connections">
        <h3 id="map-connections" className={cx(s.sectionTitle, "ct-text-label")}>Connections</h3>
        {cards.length ? (
          <ul className={s.cards}>
            {cards.map((c, i) => {
              const key = `${stationId}-${i}`;
              return (
                <li key={key}>
                  <ConnectionCard
                    agency={c.abbr ?? c.agency}
                    name={c.name}
                    summary={c.summary}
                    directions={c.directions}
                    note={c.fareNote}
                    href={c.href}
                    linkLabel={`${c.agency} timetables`}
                    open={openCard === key}
                    onToggle={() => onToggleCard(key)}
                  />
                </li>
              );
            })}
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
    </>
  );
}

// ── Station ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function stationHeader(corridor: Corridor, stationId: string, clock: number | null) {
  return { title: `${corridor.station(stationId)?.name ?? stationId} platforms`, meta: clock === null ? untilTimetable("Departures here") : formatWhen(new Date(clock)) };
}

export function StationSheet({ stationId, board, notices: scenarioNotices, clock, go }: { stationId: string; board: MapDeparture[] | null; notices: string[]; clock: number; go: Go }) {
  // Outside the scenario, 511's notices for the station, from its live stream (the station page shows the same).
  const live = useLive<StationView>(SCENARIO ? null : stationId);
  const notices = SCENARIO ? scenarioNotices : live?.view ? stationNotices(live.view.alerts, stationId).map((a) => a.title) : [];
  const from = live?.cached ? "this device's last copy from 511, not current" : live?.source === "replay" ? "a replayed 511 recording" : "511";
  const rows = board ?? [];
  const boarding = rows.filter((r) => r.status === "boarding");
  const next = rows.filter((r) => r.status !== "boarding").slice(0, 6);
  const illustrative = rows.some((r) => r.provenance === "illustrative");
  const row = (d: MapDeparture) => (
    <li key={d.train}>
      <DepartureRow
        train={d.train}
        service={chipService(d.service)}
        departs={d.departs}
        delayMinutes={d.delayMinutes}
        track={d.track}
        trackChangedFrom={d.trackChangedFrom}
        boarding={d.status === "boarding"}
        departed={d.status === "departed"}
        destination={d.destination}
        minutesUntil={minutesUntil(d, new Date(clock))}
      />
    </li>
  );
  return (
    <>
      <section className={s.section} aria-labelledby="map-boarding">
        <h3 id="map-boarding" className={cx(s.sectionTitle, "ct-text-label")}>Boarding now</h3>
        {boarding.length ? <ul className={s.rows}>{boarding.map(row)}</ul> : <p className={s.empty}>{board ? "No train at the platforms right now." : untilTimetable("The platforms")}</p>}
      </section>
      <section className={s.section} aria-labelledby="map-next">
        <h3 id="map-next" className={cx(s.sectionTitle, "ct-text-label")}>Next departures</h3>
        {next.length ? <ul className={s.rows}>{next.map(row)}</ul> : board ? <p className={s.empty}>No more departures in the next hour.</p> : null}
        <Provenance
          source={illustrative || (SCENARIO && notices.length) ? "illustrative" : "schedule"}
          detail={SCENARIO && (illustrative || notices.length) ? "Times are the published timetable; tracks, delays, boarding and notices are fixture values."
            : `Times are the published timetable; ${[illustrative ? "delays and boarding are illustrative" : "", notices.length ? `notices are from ${from}` : "", illustrative ? "" : "the station page has live delays where 511 gives them"].filter(Boolean).join("; ")}.`}
        />
      </section>
      {/* Under the board, not over it: 511's notices arrive after the timetable, and here they move only the links below. */}
      {notices.map((n) => <p key={n} className={s.notice}>{n}{SCENARIO ? null : <> <a href="/alerts">From {from}</a></>}</p>)}
      <div className={s.section}>
        <div className={s.actions}>
          <MapLink tier="area" stationId={stationId} go={go} className={s.actionLink}>Map of the area</MapLink>
          <a className={s.actionLink} href={`/stations/${stationId}`}>Station page</a>
        </div>
      </div>
    </>
  );
}

export type StationPlan = PlatformPlanProps & { illustrative: boolean };

/** The platform plan for a station at a moment: trains standing at it, arriving, or just gone, on their tracks. */
export function stationPlan(corridor: Corridor, stationId: string, vehicles: MapVehicle[], board: MapDeparture[] | null): StationPlan {
  const name = corridor.station(stationId)?.name ?? stationId;
  // Diridon's surveyed-looking plan is the scenario's (illustrative); without it every station is schematic.
  const plan = SCENARIO ? PLANS[stationId] : undefined;
  const { arrivals, ...layout } = plan ?? BY_DIRECTION;
  const trains = vehicles.flatMap((p) => {
    const at = p.between[0] === p.between[1];
    const status = at && p.between[0] === stationId ? (p.boarding ? "boarding" : "arriving")
      : !at && p.between[1] === stationId && p.fraction >= 0.6 ? "arriving"
      : !at && p.between[0] === stationId && p.fraction <= 0.2 ? "departed"
      : null;
    if (!status) return [];
    // A plan's tracks come from the real-time layer (or the plan's illustrative arrivals); elsewhere, the direction's.
    const track = plan ? Number(board?.find((d) => d.train === p.train)?.track ?? arrivals?.[p.train]) : p.direction === "nb" ? 1 : 2;
    if (!track) return [];
    return [{ number: p.train, service: chipService(p.service), track, status, direction: p.direction } as const];
  });
  return { station: name, ...layout, trains, illustrative: Boolean(plan) };
}
