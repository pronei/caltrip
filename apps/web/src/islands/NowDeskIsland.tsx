import { useEffect, useMemo, useRef, useState } from "react";
import { DepartureRow, InfoTip, LineStripKey, LINE_STRIP_HEIGHT, Provenance, type LineStripStation, type LineStripTrain } from "@caltrip/ui";
import type { StationView, VehiclesView } from "@caltrip/data/live/browser";
import type { BoardRow } from "../lib/board";
import { boardHeading } from "../lib/board-heading";
import { heardFrom, useLive, useNow } from "../lib/live";
import { positionsNote } from "../lib/positions";
import { momentAsked, onTripSaved, SAVED_TRIP_KEY } from "../lib/saved-trip";
import type { Pair } from "../lib/trips";
import type { Schedule, RealtimeSnapshot } from "@caltrip/data";
import type { TimetablePayload } from "../map/timetable";
import { PageSources } from "./PageSources";
import { Row } from "./Row";
import s from "./NowDeskIsland.module.css";

type Props = {
  /** The default saved trip, until the rider's own is read from localStorage. */
  saved: Pair;
  /** North to south, as the line runs. */
  stations: { id: string; name: string }[];
  rides: number[];
  /** The line at a glance: the 30 stations with their offsets along the line (lib/line.ts, at build time). */
  line: LineStripStation[];
  /** /map/timetable.json: the timetable the map estimates positions from. */
  timetableUrl: string;
};
type Loaded = { board: typeof import("../lib/board"); hero: typeof import("../lib/hero"); fares: Record<string, number>; srcs: Record<string, Awaited<ReturnType<typeof import("../lib/trips").loadOrigin>>["src"]> };
/** The line at a glance, loaded after hydration: the strip and its positions code, and the timetable the map uses. */
type LineModule = typeof import("../lib/line");
type Glance = { schedule: Schedule; realtime: RealtimeSnapshot };

/** A live line keeps its sentence alone: its age and publisher are the label's and its card's. */
const sentence = (n: ReturnType<typeof positionsNote>) => (n.source === "live" ? { detail: n.detail } : n);

const svc = (s: string) => (s === "express" || s === "limited" ? s : "local") as "express" | "limited" | "local";

/**
 * Now on wide screens, beside the hero: the saved origin's next trains in the trip's direction (live where 511 has
 * them) and the line at a glance. Hydrated only from 960px, after which it fetches the origin files it needs.
 */
export default function NowDeskIsland({ saved, stations, rides, line, timetableUrl }: Props) {
  const [pair, setPair] = useState<Pair>(saved);
  // Whether the page shows a hero for this pair: not with `?trip=none` (the empty saved-trip form), where the board keeps all its trains, until a trip is saved there.
  const [hasHero, setHasHero] = useState(true);
  const [loaded, setLoaded] = useState<Loaded | "offline" | null>(null);
  const [lineModule, setLineModule] = useState<LineModule | null>(null);
  const [glance, setGlance] = useState<Glance | "offline" | null>(null);
  // The hero's moment when `?at` sets one: the board lists the trains after that hero, by the schedule alone as it does.
  const [moment, setMoment] = useState<Date | null>(null);
  const asked = useRef(0);
  const live = useLive<StationView>(loaded && loaded !== "offline" && !moment ? pair.from : null);
  // 511's positions, over the timetable's estimates, once the timetable is here. A device's old copy isn't drawn.
  const fleet = useLive<VehiclesView>(glance && glance !== "offline" ? "vehicles" : null);
  const now = useNow(live);
  const boardNow = moment ?? now;
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;
  const index = (id: string) => stations.findIndex((x) => x.id === id);
  const direction = index(pair.from) < index(pair.to) ? "sb" : "nb";

  useEffect(() => {
    let p = saved;
    try { const v = JSON.parse(localStorage.getItem(SAVED_TRIP_KEY) ?? "null"); if (v && index(v.from) >= 0 && index(v.to) >= 0) p = v; } catch { /* the default */ }
    const q = new URLSearchParams(location.search);
    setMoment(momentAsked(q));
    const follow = (p: Pair, hero: boolean) => {
      setPair(p);
      setHasHero(hero);
      const n = ++asked.current;
      // A load that failed is being tried again: the board says so, and keeps the trains it has otherwise.
      setLoaded((l) => (l === "offline" ? null : l));
      Promise.all([import("../lib/board"), import("../lib/hero"), import("../lib/trips")])
        .then(([board, hero, t]) => t.loadOrigin(p.from).then((o) => ({ board, hero, fares: o.fares, srcs: { [p.from]: o.src } })))
        .then((l) => { if (n === asked.current) setLoaded(l); }, () => n === asked.current && setLoaded("offline"));
    };
    follow(p, q.get("trip") !== "none");
    // The line at a glance: the strip, and the timetable the map estimates positions from, after hydration (none of
    // it is in the page's first script; its box is, at its final height).
    const line = import("../lib/line");
    line.then(setLineModule, () => setGlance("offline"));
    Promise.all([line, fetch(timetableUrl).then((r) => (r.ok ? (r.json() as Promise<TimetablePayload>) : Promise.reject(new Error(`HTTP ${r.status}`))))])
      .then(([ln, payload]) => {
        const f = ln.timetableFeed(payload);
        setGlance({ schedule: f.schedule, realtime: f.realtime });
      })
      .catch(() => setGlance("offline"));
    // A trip saved in the hero's form brings its hero without a navigation: the board follows it.
    return onTripSaved((p) => follow(p, true));
  }, []);

  const minute = now ? Math.floor(now.getTime() / 60_000) : 0;
  const board: { rows: BoardRow[]; after: { train: number } | null } | null = useMemo(() => {
    // No file yet for a pair just saved from another station: its board is on the way.
    const src = loaded && loaded !== "offline" ? loaded.srcs[pair.from] : null;
    if (!loaded || loaded === "offline" || !src || !boardNow) return null;
    const all = loaded.board.boardAt(src, pair.from, boardNow, 0, 180, loaded.board.LATE_SLACK);
    // The hero's train is the hero, so the board lists the four after it (docs/screens/now.md › Desktop).
    const h = hasHero ? loaded.hero.heroAt(src, loaded.fares, pair, boardNow, name, rides) : null;
    const leaving = loaded.board.liveBoard(all, live?.view ?? null, boardNow, 0, 180);
    const train = Number(h?.trip.train);
    const hero = h ? { train, departsAt: h.departsAt, expectedAt: leaving.find((r) => r.train === train && r.departsAt === h.departsAt)?.expectedAt } : null;
    const rows = loaded.board.deskRows(leaving, direction, hero);
    return { rows, after: hero && loaded.board.allAfter(rows, hero, leaving) ? hero : null };
  }, [loaded, minute, moment, live?.view, pair.from, pair.to, direction, hasHero]);
  const rows = board?.rows ?? null;
  const heading = boardHeading(board?.after ?? null, name(pair.from), direction);
  // Where the trains are: the timetable's estimate at this minute, with 511's last positions over it, and 511's delays
  // for the trains it has at the rider's station. Positions move only when 511 reports again, and how often the live
  // service asks depends on its keys (`everySeconds`, on the network view; this island holds only the vehicles view,
  // so its words are true for any key count, #191).
  const fleetVehicles = fleet?.view && !fleet.cached ? fleet.view.vehicles : null;
  const trains: LineStripTrain[] | undefined = useMemo(() => {
    if (!glance || glance === "offline" || !lineModule || !now) return undefined;
    const { schedule, realtime } = glance;
    const tt = lineModule;
    const at = new Date(minute * 60_000);
    const drawn = tt.withLiveVehicles(tt.vehiclesAt(schedule, realtime, at), fleetVehicles, schedule);
    const late = tt.delays(realtime);
    if (live?.view && !live.cached) for (const d of live.view.departures) if (d.delayMinutes && d.delayMinutes > 0) late.set(d.train, d.delayMinutes);
    return tt.stripTrains(line, drawn, late, (v) => tt.runEnd(schedule, v, at, late.get(v.train)));
  }, [glance, lineModule, minute, fleetVehicles, live?.view, live?.cached]);
  const placed = trains ? trains.filter((t) => t.provenance !== "schedule").length : 0;
  const Strip = lineModule?.LineStrip ?? null;
  const anyLive = rows?.some((r) => r.provenance !== "schedule");
  const status = (text: string) => <p className={`${s.status} ct-js-only`} role="status">{text}</p>;

  return (
    <>
      <section className={`${s.desk} ${s.pane}`} aria-labelledby="desk-board">
        <div className={s.boardHead}>
          <h2 id="desk-board" className="ct-text-heading">{heading.title}</h2>
          {heading.sub ? <span className={`ct-text-small ${s.sub}`}>{heading.sub}</span> : null}
        </div>
        <div className={s.board}>
        {loaded === "offline" ? status("Can't load the timetable: you seem to be offline.")
          : !rows ? status("Loading the next trains…")
          : rows.length ? (
            <ul className={s.rows}>
              {rows.map((d) => (
                <Row key={`${d.train}-${d.departsAt}`} carryKey={`desk-${d.train}-${d.departsAt}`}><DepartureRow train={d.train} service={svc(d.service)} departs={d.departs} destination={name(d.destination)}
                  delayMinutes={d.delayMinutes} minutesUntil={Math.round(((d.expectedAt ?? d.departsAt) - boardNow!.getTime()) / 60_000)} href={rides.includes(d.train) ? `/ride/${d.train}` : undefined} /></Row>
              ))}
            </ul>
          ) : status("No more trains this way in the next three hours.")}
        </div>
        {/* The live label shares the link's 44px row, so when 511's values arrive it moves nothing (#114: on its own line
            under the rows it pushed the line at a glance down 31px). */}
        <div className={s.boardFoot}>
          <a className="ct-more" href={`/stations/${pair.from}`}>All departures at {name(pair.from)}</a>
          {loaded === "offline" || moment ? null : <PageSources of="now" live={live} used={Boolean(anyLive)} align="end" />}
        </div>
      </section>
      <section className={`card ${s.desk} ${s.line}`} aria-labelledby="desk-line">
        <div className={s.head}>
          <h2 id="desk-line" className="ct-text-heading">The line at a glance</h2>
          <a className="ct-more" href="/map">Open the live map</a>
          <GlanceTip />
        </div>
        <div className={s.lines} style={{ minHeight: LINE_STRIP_HEIGHT }}>
          {Strip ? <Strip stations={line} trains={trains} trip={pair} width={1144} sourceText={fleet?.source === "replay" ? { illustrative: "from a replayed 511 recording", estimated: "estimated from the recording's stop times" } : undefined} /> : null}
        </div>
        <LineStripKey solidLabel={fleet?.source === "replay" ? "From a 511 recording" : "Live from 511"} hollowLabel="Estimated" />
        <div className={s.glanceFoot}>
          {glance === "offline" ? status("Can't load where the trains are: you seem to be offline.")
            : !trains ? status("Loading where the trains are…")
            : (
              <>
                <PageSources of="line" live={fleet} used={placed > 0} />
                {/* The same words as the live map's Line sheet (lib/positions.ts). */}
                <Provenance
                  {...sentence(positionsNote(trains, fleet?.source, undefined, heardFrom(fleet)))}
                />
              </>
            )}
        </div>
      </section>
      <Provenance className={s.source} source={anyLive ? undefined : "schedule"} detail={anyLive ? "Times are the published timetable; delays are from 511." : undefined} />
    </>
  );
}

/** The InfoTip beside "The line at a glance": the key in sentences. The scenario's page hydrates it on its own. */
export function GlanceTip({ illustrative = false }: { illustrative?: boolean }) {
  return (
    <InfoTip label="What the marks on the line mean" title="Reading the line" align="end">
      <p>San Francisco is at the left and Gilroy at the right, with the stations spaced as they are along the tracks; the bigger rings are Express stops. Hover over the line, or tab to it, to name a station.</p>
      <p>Each mark is a train where it is now: southbound trains above the line, northbound below, each with its number in its service's colour. A +N after the number is how many minutes late 511 says the train is.</p>
      {illustrative
        ? <p>Solid marks are the fixture scenario's trains, whose positions and delays are illustrative; hollow marks are estimated from the published timetable.</p>
        : <p>Solid marks are where 511 last placed the train. 511 reports positions every minute or so, and sometimes less often, so a train may be a little further on. Hollow marks are estimated: from the published timetable, or from 511's expected stop times when the position 511 reported contradicts them.</p>}
      <p>The thick stretch is your saved trip.</p>
    </InfoTip>
  );
}
