// What the sheet says at each tier: the Line's trains and stations, an Area's connections, a Station's departures.
// The station lists and links are the accessible route through the map; each tier also lists its trains in words.
import type { MouseEvent, ReactNode } from "react";
import { connectionsAt, station, stations } from "./data";
import { departuresAt, minutesUntil } from "./data/board";
import { CONNECTION_TIMES, NOTICES, PLANS, TRACKS } from "./data/scenario";
import { chipService, SERVICE_NAME, type Connection, type VehiclePosition } from "./data/types";
import { describeTrain, trainsNear } from "./describe";
import { cx, formatClock, hhmmOf } from "./format";
import s from "./LiveMap.module.css";
import { ConnectionCardStub } from "./stubs/ConnectionCardStub";
import { DepartureRowStub } from "./stubs/DepartureRowStub";
import { LegendStub } from "./stubs/LegendStub";
import type { PlatformPlanStubProps } from "./stubs/PlatformPlanStub";
import { ProvenanceStub } from "./stubs/ProvenanceStub";
import { tierPath, type Tier } from "./tiers";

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

const when = (clock: number) => `Thursday, Oct 22, ${formatClock(hhmmOf(clock))}`;

function TrainList({ title, positions }: { title: string; positions: VehiclePosition[] }) {
  return (
    <div className="ct-sr">
      <h3>{title}</h3>
      {positions.length ? (
        <ul>
          {positions.map((p) => (
            <li key={p.train}>{describeTrain(p)}</li>
          ))}
        </ul>
      ) : (
        <p>No trains here right now.</p>
      )}
    </div>
  );
}

const POSITIONS_NOTE = "Train positions are estimated from the published timetable and replayed from 5:57 PM; live positions come with the 511 feed.";

// ── Line ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export function lineHeader(positions: VehiclePosition[], clock: number) {
  return {
    title: `${positions.length} ${positions.length === 1 ? "train" : "trains"} on the line`,
    meta: when(clock),
  };
}

export function LineSheet({ positions, go }: { positions: VehiclePosition[]; go: Go }) {
  return (
    <>
      <div className={s.section}>
        <div className={s.keyRow}>
          <LegendStub items={[{ swatch: "express", label: "Express" }, { swatch: "limited", label: "Limited" }, { swatch: "local", label: "Local" }]} />
          <span className={s.stopKey} aria-hidden="true"><i /> Express stop</span>
        </div>
        <ProvenanceStub source="illustrative" detail={POSITIONS_NOTE} />
        <TrainList title="Trains and where they are" positions={positions} />
      </div>
      <nav className={s.section} aria-labelledby="map-stations">
        <h3 id="map-stations" className={cx(s.sectionTitle, "ct-text-label")}>Stations, San Francisco to Gilroy</h3>
        <ol className={s.stations}>
          {stations.map((st) => (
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

/** Connections at a station: GTFS routes, with the fixture's illustrative next departures merged in by name. */
export function cardsFor(stationId: string): Connection[] {
  const base = connectionsAt(stationId);
  const extra = CONNECTION_TIMES[stationId] ?? [];
  const merged = base.map((c) => {
    const times = extra.find((x) => x.name === c.name);
    return times ? { ...c, ...times, provenance: "illustrative" as const } : c;
  });
  for (const x of extra) {
    if (!base.some((c) => c.name === x.name) && x.name && x.agency && x.abbr && x.kind) {
      merged.push({ routes: [], summary: "", ...x, provenance: "illustrative" } as Connection);
    }
  }
  return merged;
}

export function areaHeader(stationId: string) {
  const st = station(stationId);
  const facts = [`Zone ${st?.zone}`, st?.express ? "Express stop" : null, st?.days === "weekends" ? "Weekends only" : st?.days === "weekdays" ? "Weekdays only" : null].filter(Boolean);
  return { title: st?.name ?? stationId, meta: facts.join(" · ") };
}

const arrowLeft = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;
const arrowRight = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export function AreaSheet({ stationId, positions, openCard, onToggleCard, go }: { stationId: string; positions: VehiclePosition[]; openCard: string | null; onToggleCard: (key: string) => void; go: Go }) {
  const st = station(stationId);
  const cards = cardsFor(stationId);
  const illustrative = cards.some((c) => c.provenance === "illustrative");
  const [before, after] = (() => {
    const i = stations.findIndex((x) => x.id === stationId);
    return [stations[i - 1], stations[i + 1]];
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
        <TrainList title={`Trains near ${st?.name}`} positions={trainsNear(stationId, positions)} />
      </div>
      <section className={s.section} aria-labelledby="map-connections">
        <h3 id="map-connections" className={cx(s.sectionTitle, "ct-text-label")}>Connections</h3>
        {cards.length ? (
          <ul className={s.cards}>
            {cards.map((c, i) => {
              const key = `${stationId}-${i}`;
              return (
                <li key={key}>
                  <ConnectionCardStub
                    id={`card-${key}`}
                    agency={c.abbr}
                    name={c.name}
                    summary={c.summary}
                    directions={c.directions}
                    note={c.note}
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
          <ProvenanceStub source="illustrative" detail="Next departures for connections here are fixture values. Routes are from each agency's published timetable on 511." />
        ) : (
          <ProvenanceStub source="schedule" detail="Routes stopping within 350 m, from each agency's timetable on 511. Their departure times are not shown yet." />
        )}
      </section>
    </>
  );
}

// ── Station ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function stationHeader(stationId: string, clock: number) {
  return { title: `${station(stationId)?.name ?? stationId} platforms`, meta: when(clock) };
}

export function StationSheet({ stationId, clock, go }: { stationId: string; clock: number; go: Go }) {
  const rows = departuresAt(stationId, clock);
  const boarding = rows.filter((r) => r.status === "boarding");
  const next = rows.filter((r) => r.status !== "boarding").slice(0, 6);
  const illustrative = rows.some((r) => r.illustrative);
  const row = (d: (typeof rows)[number]) => (
    <li key={d.train}>
      <DepartureRowStub
        train={d.train}
        service={chipService(d.service)}
        departs={d.departs}
        delayMinutes={d.delayMinutes}
        track={d.track}
        trackChangedFrom={d.trackChangedFrom}
        boarding={d.status === "boarding"}
        departed={d.status === "departed"}
        destination={d.destination}
        minutesUntil={minutesUntil(d, clock)}
      />
    </li>
  );
  return (
    <>
      {NOTICES[stationId] ? <p className={s.notice}>{NOTICES[stationId]}</p> : null}
      <section className={s.section} aria-labelledby="map-boarding">
        <h3 id="map-boarding" className={cx(s.sectionTitle, "ct-text-label")}>Boarding now</h3>
        {boarding.length ? <ul className={s.rows}>{boarding.map(row)}</ul> : <p className={s.empty}>No train at the platforms right now.</p>}
      </section>
      <section className={s.section} aria-labelledby="map-next">
        <h3 id="map-next" className={cx(s.sectionTitle, "ct-text-label")}>Next departures</h3>
        {next.length ? <ul className={s.rows}>{next.map(row)}</ul> : <p className={s.empty}>No more departures in the next hour.</p>}
        <ProvenanceStub
          source={illustrative ? "illustrative" : "schedule"}
          detail={illustrative ? "Times are the published timetable; tracks, delays and boarding status are fixture values." : "Tracks appear for the next hour, from live data."}
        />
      </section>
      <div className={s.section}>
        <div className={s.actions}>
          <MapLink tier="area" stationId={stationId} go={go} className={s.actionLink}>Map of the area</MapLink>
          <a className={s.actionLink} href={`/stations/${stationId}`}>Station page</a>
        </div>
      </div>
    </>
  );
}

/** The platform plan for a station at a moment: trains standing at it, arriving, or just gone. */
export function stationPlan(stationId: string, positions: VehiclePosition[]): PlatformPlanStubProps {
  const st = station(stationId);
  const plan = PLANS[stationId];
  const trains = positions.flatMap((p) => {
    const status = p.boarding && p.between[0] === stationId ? "boarding"
      : !p.boarding && p.between[1] === stationId && p.fraction >= 0.6 ? "arriving"
      : !p.boarding && p.between[0] === stationId && p.fraction <= 0.2 ? "departed"
      : null;
    if (!status) return [];
    // Without published track numbers, a station's tracks are its two directions; Diridon's come from the fixture.
    const track = plan ? Number(TRACKS[stationId]?.[p.train]?.track) : p.direction === "nb" ? 2 : 1;
    if (!track) return [];
    return [{ number: p.train, service: chipService(p.service), serviceName: SERVICE_NAME[p.service], track, status, direction: p.direction } as const];
  });
  if (plan) return { station: st?.name ?? stationId, ...plan, trains };
  return {
    station: st?.name ?? stationId,
    tracks: 2,
    trackLabels: { 2: "Northbound", 1: "Southbound" },
    platforms: [{ kind: "side", beside: [2] }, { kind: "side", beside: [1] }],
    trains,
  };
}

