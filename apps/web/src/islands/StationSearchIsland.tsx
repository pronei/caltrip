import { useEffect, useMemo, useState } from "react";
import type { LatLon, NearStop, Place, PlaceGroup, Reach, Stop } from "@caltrip/data";
import { fold } from "@caltrip/data/places/match";
import { Icon, Search } from "@caltrip/ui";
import { caltrainStops, KIND, LOCATE_COPY, loadPlaces, loadQuery, loadStops, locate, miles, milesRange, type LocateError, type Query, type StationItem } from "../lib/places";
import s from "./StationSearchIsland.module.css";

type Props = { stations: StationItem[] };
type Caltrain = Stop & StationItem;
type Where = Reach<Caltrain>;
type Located = { state: "idle" | "asking" } | { state: "found"; reach: Where } | { state: "error"; error: LocateError };
type Loaded = { places: Place[]; others: Stop[] } & Query;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const FAR_NOTE = "long way from the Caltrain line.";

/**
 * What is near, as the card shows it: the three nearest Caltrain stations as links ("Palo Alto · 0.9 mi", "also BART"
 * where a BART or VTA station shares the site; a range when the places in a group differ) with Plan links from and to
 * the nearest, then BART and VTA light rail where they are closer or Caltrain is far, as plain text: Caltrip has no pages for them.
 * `label` is given once for a whole result list, not for each card.
 */
function Nearby({ reach, metres, label }: { reach: Where; metres?: Record<string, [number, number]>; label?: string }) {
  const first = reach.near[0]?.stop;
  const away = (n: NearStop<Stop>) => (metres?.[n.stop.id] ? milesRange(metres[n.stop.id]!) : miles(n.metres));
  const several = reach.others.length > 0;
  return (
    <>
      {several ? <p className={s.nearLabel}>Caltrain, straight-line</p> : label ? <p className={s.nearLabel}>{label}</p> : null}
      <ul className={s.near}>
        {reach.near.map((n) => (
          <li key={n.stop.id}>
            <a href={`/stations/${n.stop.id}`}>
              <span>{n.stop.name}</span>
              {n.also ? <><span aria-hidden="true">·</span> <span className={s.also}>also {n.also.map((a) => a.label).join(" and ")}</span></> : null}
              <span aria-hidden="true">·</span> <span className={s.mi}>{away(n)}</span>
            </a>
          </li>
        ))}
      </ul>
      {first ? (
        <p className={s.plan}>
          <a href={`/plan?from=${first.id}`}>Plan from here<span className="ct-sr"> (from {first.name})</span></a>
          <a href={`/plan?to=${first.id}`}>Plan to here<span className="ct-sr"> (to {first.name})</span></a>
        </p>
      ) : null}
      {reach.others.map((line) => (
        <div key={line.agency}>
          <p className={s.nearLabel}>{line.label}, straight-line</p>
          <ul className={s.near}>
            {line.near.map((n) => (
              <li key={n.stop.id}>
                <span className={s.stop}>
                  <span>{n.stop.name}</span> <span aria-hidden="true">·</span> <span className={s.mi}>{away(n)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** What the status line says once the position is known: the nearest station, then the other agencies' where they are listed. */
function foundStatus(reach: Where): string {
  const c = reach.near[0];
  if (!c) return "No station found.";
  if (!reach.others.length) return `Nearest station to you: ${c.stop.name}, ${miles(c.metres)}.`;
  return [`Nearest Caltrain station to you: ${c.stop.name}, ${miles(c.metres)}.`, ...reach.others.map((l) => `Nearest ${l.label} station: ${l.near[0]!.stop.name}, ${miles(l.near[0]!.metres)}.`)].join(" ");
}

/**
 * Station and place finder. Station names filter as you type; under them, places from the gazetteer (fetched on the
 * first keystroke, never bundled) with their nearest stations in a straight line: Caltrain's, and BART's and VTA light
 * rail's where they are nearer. "Use my location" asks for the position only on a click and keeps it nowhere. The list
 * is plain links and the form GETs ?q=, so it works without script.
 */
export default function StationSearchIsland({ stations }: Props) {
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
  // Stations fold accents the way places do, so "san josé" finds San Jose Diridon as well as the places.
  const folded = fold(q);
  const shown = useMemo(() => (folded ? stations.filter((x) => fold(x.name).includes(folded)) : stations), [folded, stations]);
  const zones = useMemo(() => [...new Set(shown.map((x) => x.zone))], [shown]);
  const loaded = typeof places === "object" && places !== null ? places : null;
  // Matching and the distances behind it run when the query or the loaded data change, not on every render.
  const { found, groups } = useMemo(() => {
    if (!needle || !loaded) return { found: [] as Place[], groups: [] as PlaceGroup<Place, Caltrain>[] };
    const reach = (p: Place) => loaded.reachOf(p, stops, loaded.others);
    const found = loaded.matchPlaces(needle, loaded.places, 5, (p) => reach(p).far);
    return { found, groups: loaded.groupByReach(found, reach) };
  }, [needle, loaded, stops]);
  const count = !needle
    ? `${stations.length} stations, San Francisco to Gilroy`
    : loaded ? `${plural(shown.length, "station")}, ${plural(found.length, "place")}` : plural(shown.length, "station");

  return (
    <div className={s.root}>
      <div id="station-search">
        <Search label="Search stations and places" placeholder="Station, city, ZIP or landmark" value={q} onChange={type} action="/stations" name="q" onSubmit={() => {
          if (shown.length === 1) location.href = `/stations/${shown[0]!.id}`;
        }} />
      </div>
      <div className={`${s.locate} ct-js-only`}>
        <button type="button" className={s.locateButton} onClick={findMe} aria-disabled={located.state === "asking"}>
          <Icon name="pin" size={20} /> {located.state === "asking" ? "Finding you…" : "Use my location"}
        </button>
        <p className={s.note} role="status">{status}</p>
      </div>
      {located.state === "found" ? (
        <section aria-labelledby="near-you" className={s.card}>
          <h2 id="near-you" className={s.placeName}>Near you</h2>
          {located.reach.far ? <p className={s.meta}>You’re a {FAR_NOTE}</p> : null}
          <Nearby reach={located.reach} label="Nearest stations, straight-line" />
          <p className={s.fine}>Your location stays on this device and isn’t saved.</p>
          {located.reach.others.length ? <p className={s.fine}>Stations from BART’s and VTA’s published schedules via 511.</p> : null}
        </section>
      ) : null}
      <p className={s.count} aria-live="polite">{count}</p>
      {zones.map((z) => (
        <section key={z} aria-labelledby={`zone-${z}`} className={s.zone}>
          <h2 id={`zone-${z}`} className="ct-text-label">Zone {z}</h2>
          <ul className={s.list}>
            {/* A station with no trains in the published schedule (Stanford: event days only) says so. */}
            {shown.filter((x) => x.zone === z).map((x, i, all) => <li key={x.id} className={i && i === Math.ceil(all.length / 2) ? s.columnTop : undefined}><a href={`/stations/${x.id}`}><span data-vt="station">{x.name}</span>{x.served ? null : <span className={s.unserved}>No regular service</span>}</a></li>)}
          </ul>
        </section>
      ))}
      {found.length ? (
        <section aria-labelledby="places" className={s.zone}>
          <h2 id="places" className="ct-text-label">Places</h2>
          <p className={s.nearLabel}>Nearest stations, straight-line</p>
          <ul className={s.places}>
            {groups.map((g) => (
              <li key={g.places.map((p) => `${p.kind}:${p.name}:${p.lat}:${p.lon}`).join("|")} className={s.card}>
                <ul className={s.names}>
                  {g.places.map((p) => (
                    <li key={`${p.kind}:${p.name}:${p.lat}:${p.lon}`}>
                      <h3 className={s.placeName}>{p.name}</h3>
                      <p className={s.meta}>{KIND[p.kind]}{p.city ? ` · near ${p.city}` : ""}</p>
                    </li>
                  ))}
                </ul>
                {g.reach.far ? <p className={s.meta}>A {FAR_NOTE}</p> : null}
                <Nearby reach={g.reach} metres={g.metres} />
              </li>
            ))}
          </ul>
          <p className={s.fine}>
            Places from OpenStreetMap and US Census ZIP areas. Distances are straight-line.
            {loaded && loaded.others.length ? " Stations from BART’s and VTA’s published schedules via 511." : ""}
          </p>
        </section>
      ) : null}
      {needle && places === "failed" ? <p className={s.count}>{shown.length ? "" : `No station matches “${q}”. `}Places need a connection the first time.</p> : null}
      {needle && !shown.length && loaded && !found.length ? (
        <p className={s.count}>No station or place matches “{q}”. Street addresses aren’t searchable yet; try a city, neighbourhood, ZIP code or landmark.</p>
      ) : null}
    </div>
  );
}
