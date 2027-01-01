import { useEffect, useMemo, useState } from "react";
import type { LatLon, Place, PlaceGroup, Stop } from "@caltrip/data";
import { Icon, Search } from "@caltrip/ui";
import { caltrainStops, LOCATE_COPY, loadPlaces, loadQuery, loadStops, locate, type LocateError, type Query, type StationItem } from "../lib/places";
import type { StationsList } from "../lib/stationsList";
import { List } from "../stations/List";
import { groupsOf, tally } from "../stations/model";
import { foundStatus, NearYou, PlacesFound, type Caltrain, type Where } from "../stations/Places";
import s from "./StationSearchIsland.module.css";

/** `list`: every system's stations by line, made at build time. `stations`: Caltrain's with their places, for the distances. */
type Props = { list: StationsList; stations: StationItem[] };
type Located = { state: "idle" | "asking" } | { state: "found"; reach: Where } | { state: "error"; error: LocateError };
type Loaded = { places: Place[]; others: Stop[] } & Query;

/**
 * Station and place finder. Station names filter as you type; under them, places from the gazetteer (fetched on the
 * first keystroke, never bundled) with their nearest stations in a straight line: Caltrain's, and BART's and VTA light
 * rail's where they are nearer. "Use my location" asks for the position only on a click and keeps it nowhere. The list
 * is plain links and the form GETs ?q=, so it works without script.
 */
export default function StationSearchIsland({ list, stations }: Props) {
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Loaded | "loading" | "failed" | null>(null);
  const [located, setLocated] = useState<Located>({ state: "idle" });
  const stops = useMemo(() => caltrainStops(stations), [stations]);

  const wantPlaces = () => {
    if (places !== null && places !== "failed") return;
    setPlaces("loading");
    loadPlaces().then(setPlaces, () => setPlaces("failed"));
  };
  const type = (v: string) => {
    setQ(v);
    if (v.trim()) wantPlaces();
  };
  useEffect(() => {
    const initial = new URLSearchParams(location.search).get("q");
    if (initial) type(initial);
    if (location.hash === "#station-search") document.querySelector<HTMLInputElement>("#station-search input")?.focus();
  }, []);
  const findMe = () => {
    if (located.state === "asking") return; // aria-disabled keeps focus on the button, so clicks are ignored by hand
    setLocated({ state: "asking" });
    Promise.all([locate(), loadQuery(), loadStops()]).then(
      ([at, { reachOf }, others]: [LatLon, Query, Stop[]]) => setLocated({ state: "found", reach: reachOf(at, stops, others) }), // the position itself goes no further
      // `locate` rejects with a code; anything else is a chunk or file failing to load, which is the network's doing.
      (error: LocateError | Error) => setLocated({ state: "error", error: typeof error === "string" ? error : "offline" }),
    );
  };
  // One status element, always mounted (screen readers miss one that appears together with its text): it hears the
  // result as it arrives, the nearest station or why there isn't one.
  const status = located.state === "error" ? LOCATE_COPY[located.error]
    : located.state === "asking" ? "Finding your location…"
    : located.state === "found" ? foundStatus(located.reach)
    : "";

  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => groupsOf(list, { q, system: "all", off: new Set() }), [list, q]);
  const { shown: count } = tally(list, shown);
  const loaded = typeof places === "object" && places !== null ? places : null;
  // Matching and the distances behind it run when the query or the loaded data change, not on every render.
  const { found, groups } = useMemo(() => {
    if (!needle || !loaded) return { found: [] as Place[], groups: [] as PlaceGroup<Place, Caltrain>[] };
    const reach = (p: Place) => loaded.reachOf(p, stops, loaded.others);
    const found = loaded.matchPlaces(needle, loaded.places, 5, (p) => reach(p).far);
    return { found, groups: loaded.groupByReach(found, reach) };
  }, [needle, loaded, stops]);

  return (
    <div className={s.root}>
      <div id="station-search">
        <Search label="Search stations and places" placeholder="Station, city, ZIP or landmark" value={q} onChange={type} action="/stations" name="q" onSubmit={() => {
          if (count === 1) location.href = list.stations[shown[0]!.rows[0]!.station]!.href;
        }} />
      </div>
      <div className={`${s.locate} ct-js-only`}>
        <button type="button" className={s.locateButton} onClick={findMe} aria-disabled={located.state === "asking"}>
          <Icon name="pin" size={20} /> {located.state === "asking" ? "Finding you…" : "Use my location"}
        </button>
        <p className={s.note} role="status">{status}</p>
      </div>
      {located.state === "found" ? (
        <NearYou reach={located.reach} />
      ) : null}
      <List list={list} groups={shown} q={q} />
      {found.length ? <PlacesFound groups={groups} others={Boolean(loaded?.others.length)} /> : null}
      {needle && places === "failed" ? <p className={s.count}>{count ? "" : `No station matches “${q}”. `}Places need a connection the first time.</p> : null}
      {needle && !count && loaded && !found.length ? (
        <p className={s.count}>No station or place matches “{q}”. Street addresses aren’t searchable yet; try a city, neighbourhood, ZIP code or landmark.</p>
      ) : null}
    </div>
  );
}
