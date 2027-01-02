import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LatLon, Place, PlaceGroup, Stop } from "@caltrip/data";
import { Icon, Search, useShunt } from "@caltrip/ui";
import { caltrainStops, coverage, LOCATE_COPY, loadPlaces, loadQuery, loadStops, locate, outside, regionOfPoint, type LocateError, type PlaceSearch, type Query, type StationItem } from "../lib/places";
import type { StationsList } from "../lib/stationsList";
import { LineCard } from "../stations/LineCard";
import { List } from "../stations/List";
import { groupsOf, linesOf, onlyMatch, tally, type Filter, type Group } from "../stations/model";
import { foundStatus, NearYou, PlacesFound, type Where } from "../stations/Places";
import { addressWith, stationFromAddress } from "../stations/pane";
import { SystemChips } from "../stations/SystemChips";
import { useLineCard } from "../stations/useLineCard";
import s from "./StationSearchIsland.module.css";

/** `list`: every station of the region by system and line, made at build time. `stations`: Caltrain's with their places, for the distances. */
type Props = {
  list: StationsList; stations: StationItem[];
  /** What searching the region's places takes; null where it has no gazetteer. */
  places: PlaceSearch | null;
  /** Where the list is from, under it. */
  from: string;
};
type Located = { state: "idle" | "asking" } | { state: "found"; reach: Where } | { state: "outside"; region?: PlaceSearch["covered"][number] } | { state: "error"; error: LocateError };
type Loaded = { places: Place[]; others: Stop[] } & Query;

const NO_LINES: ReadonlySet<string> = new Set();
type Pane = typeof import("../stations/StationPane").default;
let chunk: Promise<Pane> | null = null;
/** The pane's code, asked for as soon as a pointer, a finger or the focus is on the list. A failed load is tried again. */
const loadPane = () => (chunk ??= import("../stations/paneChunk").then((m) => m.stationPane()).catch((e) => { chunk = null; throw e; }));
const warm = () => void loadPane().catch(() => {});
/** Puts a station (or none) in the address: in an entry of its own, marked so that closing goes back over it, or in this one. */
const address = (id: string | null, own?: boolean) =>
  history[own ? "pushState" : "replaceState"](own ? { pane: 1 } : history.state, "", location.pathname + addressWith(location.search, id));

/**
 * The station open in the pane, held by the address (`?station=`). A row adds one history entry and every way of
 * closing goes back over it, so Back closes the pane and none pile up; another station opened from the pane takes the
 * entry's place. Opened at its address there is no entry of ours to go back over, so closing rewrites the address.
 */
function useStationPane(list: StationsList) {
  const [Pane, setPane] = useState<{ C: Pane } | null>(null);
  const [station, setStation] = useState<number | null>(null);
  /** The row it was opened from, and the row asked for last: a slow load opens only that one. */
  const from = useRef<HTMLElement | null>(null), asked = useRef<HTMLElement | null>(null);
  /** Going back is not done when it is asked for; a second close meanwhile would leave the page. */
  const going = useRef(false);

  useEffect(() => {
    const read = () => {
      going.current = false;
      const i = stationFromAddress(location.search, list);
      if (i === null) {
        if (/[?&]station=/.test(location.search)) address(null);
        return setStation(null);
      }
      loadPane().then((C) => {
        if (stationFromAddress(location.search, list) !== i) return; // gone back from before its code came
        setPane({ C });
        setStation(i);
      }, () => {});
    };
    read();
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, [list]);

  const open = useCallback((i: number, row: HTMLAnchorElement) => {
    asked.current = row;
    loadPane().then((C) => {
      if (asked.current !== row) return;
      asked.current = null;
      row.focus({ preventScroll: true }); // Safari doesn't focus a link that is clicked
      from.current = row;
      address(list.stations[i]!.id, true);
      setPane({ C });
      setStation(i);
    }, () => { location.href = row.href; });
  }, [list]);
  const change = (i: number) => {
    address(list.stations[i]!.id);
    setStation(i);
  };
  const close = () => {
    if (going.current) return;
    if (history.state?.pane) {
      going.current = true;
      return history.back();
    }
    address(null);
    setStation(null);
  };

  // Closed: back to the row it was opened from, or opened at its address, to that station's row.
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (station === null && last.current !== null) {
      (from.current ?? document.querySelector<HTMLElement>(`[data-row$="|${list.stations[last.current]!.id}"] a`))?.focus();
      from.current = null;
    }
    last.current = station;
  }, [station]);

  return { open, pane: Pane ? <Pane.C list={list} station={station} onClose={close} onStation={change} /> : null };
}

/** What Shunt follows: every row, every line's head and every system's. */
const keysOf = (groups: Group[]) => [...new Set(groups.map((g) => `s|${g.system}`)), ...groups.flatMap((g) => [g.key, ...g.rows.map((r) => r.key)])];
/**
 * Stations: every station of a region, by system and line, and what narrows them. From two systems up a chip chooses one; the search
 * narrows by name as you type, in any system. Under the list, places from the gazetteer (fetched on the first
 * keystroke, never bundled) with their nearest stations in a straight line: in the Bay Caltrain's, and BART's and VTA
 * light rail's where they are nearer; in a region without a main railway, all its systems'. "Near me" asks for the position only on a press and keeps it nowhere. The list is plain links
 * and the form GETs ?q=, so it works without script. With it, a row opens its station in the pane (`useStationPane`).
 */
export default function StationSearchIsland({ list, stations, places: search, from }: Props) {
  const [filter, setFilter] = useState<Filter>({ q: "", system: "all", off: NO_LINES });
  const [places, setPlaces] = useState<Loaded | "loading" | "failed" | null>(null);
  const [located, setLocated] = useState<Located>({ state: "idle" });
  const stops = useMemo(() => caltrainStops(stations), [stations]);
  /** No main railway: the stops file's stations are the region's own. */
  const only = !stations.length;
  const reachFrom = useCallback(({ reachOf }: Query, others: Stop[]) => (at: LatLon): Where => (only ? reachOf(at, others) : reachOf(at, stops, others)), [stops, only]);
  const page = useMemo(() => (search ? { far: search.far, planner: search.planner, hrefs: new Map(list.stations.map((x) => [x.id, x.href])) } : null), [list, search]);
  const several = list.systems.length > 1;
  const empty = useMemo(() => list.systems.filter((x) => !linesOf(list, x).length), [list]);
  const narrow = (to: Partial<Filter>) => setFilter((f) => ({ ...f, ...to }));
  const { q } = filter;
  const multi = useMemo(() => new Set(list.systems.filter((x) => linesOf(list, x).length > 1)), [list]);
  const card = useLineCard(multi);
  const { open: openStation, pane } = useStationPane(list);
  /** What pressed a chip: a click doesn't say in every browser. "" is the keyboard. */
  const pointer = useRef("");
  const finder = useRef<HTMLDivElement>(null);
  /** The only way lines go on and off: the list under the card shrinks or grows, and that scroll isn't the rider's. */
  const switchLines = (ids: readonly string[], on: boolean) => {
    card.quiet();
    setFilter((f) => {
      const off = new Set(f.off);
      for (const id of ids) if (on) off.delete(id); else off.add(id);
      return { ...f, off };
    });
  };

  const wantPlaces = () => {
    if (!search || (places !== null && places !== "failed")) return;
    setPlaces("loading");
    loadPlaces(search.files, only).then(setPlaces, () => setPlaces("failed"));
  };
  const type = (v: string) => {
    narrow({ q: v });
    if (v.trim()) wantPlaces();
  };
  useEffect(() => {
    const initial = new URLSearchParams(location.search).get("q");
    if (initial) type(initial);
    if (location.hash === "#station-search") document.querySelector<HTMLInputElement>("#station-search input")?.focus();
  }, []);
  const findMe = () => {
    if (!search || located.state === "asking") return; // aria-disabled keeps focus on the button, so clicks are ignored by hand
    setLocated({ state: "asking" });
    Promise.all([locate(), loadQuery(), loadStops(search.files)]).then(([at, query, others]: [LatLon, Query, Stop[]]) => {
      if (only && !others.length) throw new Error("stops.json: no stops");
      const reach = reachFrom(query, others)(at); // the position itself goes no further
      setLocated(outside(at, reach.far, search) ? { state: "outside", region: regionOfPoint(at, search) } : { state: "found", reach });
    }).catch(
      // `locate` rejects with a code; anything else is a chunk or file failing to load, which is the network's doing.
      (error: LocateError | Error) => setLocated({ state: "error", error: typeof error === "string" ? error : "offline" }),
    );
  };
  // One status element, always mounted (screen readers miss one that appears together with its text): it hears the
  // result as it arrives, the nearest station or why there isn't one.
  const status = located.state === "error" ? LOCATE_COPY[located.error]
    : located.state === "asking" ? "Finding your location…"
    : located.state === "found" ? foundStatus(located.reach)
    : located.state === "outside" ? `None of these stations is near you. ${coverage(search!)}`
    : "";

  const groups = useMemo(() => groupsOf(list, filter), [list, filter]);
  // The figures are the new list's at once; the rows on screen are the old one's until those leaving have gone.
  const count = tally(list, groups);
  const { shown, leaving, arriving } = useShunt(groups, keysOf);
  const settled = !leaving.size;
  const needle = q.trim().toLowerCase();
  const loaded = typeof places === "object" && places !== null ? places : null;
  // Matching and the distances behind it run when the query or the loaded data change, not on every render.
  const { found, near } = useMemo(() => {
    if (!needle || !loaded) return { found: [] as Place[], near: [] as PlaceGroup<Place>[] };
    const reach = reachFrom(loaded, loaded.others);
    const found = loaded.matchPlaces(needle, loaded.places, 5, (p) => reach(p).far);
    return { found, near: loaded.groupByReach(found, reach) };
  }, [needle, loaded, reachFrom]);

  const chosen = filter.system === "all" ? [] : linesOf(list, filter.system);
  const allOff = chosen.length > 0 && chosen.every((i) => filter.off.has(list.lines[i]!.id));
  const backOn = () => {
    switchLines([...filter.off], true);
    // The button goes with the message, so focus goes to the chip those lines are behind.
    finder.current?.querySelector<HTMLElement>(`[data-chip="${filter.system}"] button`)?.focus();
  };
  const linesBack = filter.off.size ? <button type="button" className={s.button} onClick={backOn}>Switch every line back on</button> : null;

  return (
    <div className={s.root}>
      <div id="station-search" className={s.finder} ref={finder}>
        <Search
          label={search ? "Search stations, stops and places" : "Search stations"} placeholder={search ? "Station, stop, city or ZIP" : "Station name"} value={q} onChange={type} action={`${list.prefix}/stations`} name="q"
          onSubmit={() => {
            const one = needle ? onlyMatch(list, groups) : undefined;
            if (one) location.href = one.href;
          }}
          status={
            <span role="status" className={s.tally} data-alone={several ? undefined : ""}>
              <span className={s.figure}>{count.shown}</span>{" "}
              {count.shown === count.total ? "in all" : <>of <span className={s.figure}>{count.total}</span><span className="ct-sr"> stations{found.length ? `, ${found.length} place${found.length === 1 ? "" : "s"}` : ""}</span></>}
            </span>
          }
          after={!search ? undefined :
            <button type="button" className={`${s.near} ct-js-only`} onClick={findMe} aria-disabled={located.state === "asking"}>
              <Icon name="pin" size={20} /> {located.state === "asking" ? "Finding you…" : "Near me"}
            </button>
          }
        />
        {several ? <SystemChips
          list={list} filter={filter} empty={empty} open={card.leaving ? null : card.open}
          onSystem={(system) => {
            card.quiet();
            card.pressed(system, pointer.current);
            narrow({ system });
          }}
          wrap={(system, chip) => (
            <span
              className={s.chip}
              {...card.chip(system)}
              onPointerDown={(e) => { pointer.current = e.pointerType; }}
              onKeyDown={(e) => { pointer.current = ""; card.chip(system).onKeyDown(e); }}
            >
              {chip}
            </span>
          )}
        /> : null}
        {card.open ? (
          <LineCard
            list={list} system={card.open} off={filter.off} leaving={card.leaving} touch={card.touch} onSwitch={switchLines} handlers={card.card}
            anchor={finder.current?.querySelector(`[data-chip="${card.open}"]`) ?? null}
          />
        ) : null}
      </div>
      <p className={s.note} role="status">{status}</p>
      {located.state === "outside" && located.region ? <p className={s.note}><a href={located.region.href}>Stations in {located.region.said}</a></p> : null}
      {located.state === "found" && page ? <NearYou reach={located.reach} page={page} /> : null}
      <div onPointerOver={warm} onTouchStart={warm} onFocusCapture={warm}>
        <List list={list} groups={shown} q={q} leaving={leaving} arriving={arriving} onOpen={openStation} />
      </div>
      {settled && allOff ? (
        <div className={s.empty}>
          <p className="ct-text-heading">Every line here is switched off</p>
          {linesBack}
        </div>
      ) : settled && !groups.length ? (
        <div className={s.empty}>
          <p className="ct-text-heading">No station matches “{q.trim()}”</p>
          <p>{!several ? "Try fewer letters." : filter.off.size ? "Try fewer letters, another system, or switch its lines back on." : "Try fewer letters, or another system."}</p>
          {linesBack}
          {loaded && !found.length ? <p>No place matches either. Street addresses aren’t searchable yet; try a city, neighbourhood, ZIP code or landmark.{search && search.covered.length > 1 ? ` ${coverage(search)}` : ""}</p> : null}
        </div>
      ) : null}
      {found.length && page ? <PlacesFound groups={near} others={!only && Boolean(loaded?.others.length)} page={page} /> : null}
      {needle && places === "failed" ? <p className={s.fine}>Places need a connection the first time.</p> : null}
      <p className={s.fine}>{from}</p>
      {pane}
    </div>
  );
}
