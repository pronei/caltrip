import { useEffect, useMemo, useState } from "react";
import { Cadence, DepartureRow, LiveDot, Provenance } from "@caltrip/ui";
import type { StationView } from "@caltrip/data/live/browser";
import type { BoardRow } from "../lib/board";
import { ageSeconds, useLive, useNow } from "../lib/live";
import type { Pair } from "../lib/trips";
import { Row } from "./Row";
import s from "./NowDeskIsland.module.css";

type Props = {
  /** The default saved trip, until the rider's own is read from localStorage. */
  saved: Pair;
  /** North to south, as the line runs. */
  stations: { id: string; name: string }[];
  rides: number[];
  /** The two boards in "the line at a glance". */
  glance: { id: string; direction: "nb" | "sb" }[];
};
type Loaded = { board: typeof import("../lib/board"); srcs: Record<string, Awaited<ReturnType<typeof import("../lib/trips").loadOrigin>>["src"]> };

const svc = (s: string) => (s === "express" || s === "limited" ? s : "local") as "express" | "limited" | "local";

/**
 * Now on wide screens, beside the hero: the saved origin's next trains in the trip's direction (live where 511 has
 * them) and the line at a glance. Hydrated only from 960px, after which it fetches the origin files it needs.
 */
export default function NowDeskIsland({ saved, stations, rides, glance }: Props) {
  const [pair, setPair] = useState<Pair>(saved);
  const [loaded, setLoaded] = useState<Loaded | "offline" | null>(null);
  const live = useLive<StationView>(loaded && loaded !== "offline" ? pair.from : null);
  const now = useNow(live);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;
  const index = (id: string) => stations.findIndex((x) => x.id === id);
  const direction = index(pair.from) < index(pair.to) ? "sb" : "nb";

  useEffect(() => {
    let p = saved;
    try { const v = JSON.parse(localStorage.getItem("caltrip.savedTrip") ?? "null"); if (v && index(v.from) >= 0 && index(v.to) >= 0) p = v; } catch { /* the default */ }
    setPair(p);
    const ids = [...new Set([p.from, ...glance.map((g) => g.id)])];
    Promise.all([import("../lib/board"), import("../lib/trips")])
      .then(([board, t]) => Promise.all(ids.map((id) => t.loadOrigin(id))).then((os) => ({ board, srcs: Object.fromEntries(ids.map((id, i) => [id, os[i]!.src])) })))
      .then(setLoaded, () => setLoaded("offline"));
  }, []);

  const minute = now ? Math.floor(now.getTime() / 60_000) : 0;
  const rows: BoardRow[] | null = useMemo(() => {
    if (!loaded || loaded === "offline" || !now) return null;
    const all = loaded.board.boardAt(loaded.srcs[pair.from]!, pair.from, now, 0, 180, loaded.board.LATE_SLACK);
    return loaded.board.liveBoard(all, live?.view ?? null, now, 0, 180).filter((r) => r.direction === direction && r.status !== "departed").slice(0, 4);
  }, [loaded, minute, live?.view, pair.from, direction]);
  const lines = useMemo(() => {
    if (!loaded || loaded === "offline" || !now) return null;
    return glance.map((g) => ({
      ...g,
      departures: loaded.board.boardAt(loaded.srcs[g.id]!, g.id, now, 0, 60).filter((r) => r.direction === g.direction && r.departsAt >= now.getTime())
        .map((r) => ({ time: wall(r.departs), service: svc(r.service) })),
    }));
  }, [loaded, minute]);
  const age = ageSeconds(live, now);
  const anyLive = rows?.some((r) => r.provenance !== "schedule");
  const status = (text: string) => <p className={`${s.status} ct-js-only`} role="status">{text}</p>;

  return (
    <>
      <section className={`card ${s.desk}`} aria-labelledby="desk-board">
        <h2 id="desk-board" className="ct-text-heading">Next trains · {name(pair.from)} {direction === "sb" ? "southbound" : "northbound"}</h2>
        <div className={s.board}>
        {loaded === "offline" ? status("Can't load the timetable: you seem to be offline.")
          : !rows ? status("Loading the next trains…")
          : rows.length ? (
            <ul className={s.rows}>
              {rows.map((d) => (
                <Row key={`${d.train}-${d.departsAt}`} carryKey={`desk-${d.train}-${d.departsAt}`}><DepartureRow train={d.train} service={svc(d.service)} departs={d.departs} destination={name(d.destination)}
                  delayMinutes={d.delayMinutes} minutesUntil={Math.round(((d.expectedAt ?? d.departsAt) - now!.getTime()) / 60_000)} href={rides.includes(d.train) ? `/ride/${d.train}` : undefined} /></Row>
              ))}
            </ul>
          ) : status("No more trains this way in the next three hours.")}
        </div>
        {rows && anyLive && age !== null ? <p className={s.fresh}><LiveDot ageSeconds={age} stale={live!.stale} /></p> : null}
        <a className={s.more} href={`/stations/${pair.from}`}>All departures at {name(pair.from)}</a>
      </section>
      <section className={`card ${s.desk}`} aria-labelledby="desk-line">
        <h2 id="desk-line" className="ct-text-heading">The line at a glance</h2>
        <div className={s.lines}>
        {lines && now ? (
          <ul className={s.glance}>
            {lines.map((g) => (
              <li key={g.id}>
                <a href={`/stations/${g.id}`} className={s.glanceName}><span data-vt="station">{name(g.id)}</span> <span>{g.direction === "sb" ? "Southbound" : "Northbound"}</span></a>
                <Cadence now={now} timeZone="America/Los_Angeles" departures={g.departures} />
              </li>
            ))}
          </ul>
        ) : status(loaded === "offline" ? "Can't load the timetable: you seem to be offline." : "Loading…")}
        </div>
        <p className={`ct-text-small ${s.muted}`}>Two stations for now; every station has its own board.</p>
      </section>
      <Provenance source={anyLive ? "live" : "schedule"} asOf={anyLive && live?.asOf ? new Date(live.asOf) : undefined} now={now ?? undefined} detail={anyLive ? "Times are the published timetable; delays are from 511." : undefined} />
    </>
  );
}

/** Service-day "24:05" as the wall clock "00:05", for the Cadence. */
const wall = (t: string) => `${String(Number(t.slice(0, 2)) % 24).padStart(2, "0")}${t.slice(2)}`;
