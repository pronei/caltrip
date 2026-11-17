import { useEffect, useState } from "react";
import type { NearStop, Place, Stop } from "@caltrip/data";
import { Icon, Search } from "@caltrip/ui";
import { caltrainStops, KIND, LOCATE_COPY, loadPlaces, loadQuery, locate, miles, type LocateError, type Query, type StationItem } from "../lib/places";
import s from "./StationSearchIsland.module.css";

type Props = { stations: StationItem[] };
type Located = { state: "idle" | "asking" } | { state: "found"; near: NearStop<Stop & StationItem>[] } | { state: "error"; error: LocateError };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Beyond this, the nearest Caltrain station is no practical answer; say so rather than only list far stations. */
const FAR_METRES = 25 * 1609.344;

/** The nearest three stations as links, "Palo Alto · 0.9 mi", and Plan links from and to the nearest. */
function Nearby({ near, label }: { near: NearStop<Stop & StationItem>[]; label: string }) {
  const first = near[0]?.stop;
  return (
    <>
      <p className={s.nearLabel}>{label}</p>
      <ul className={s.near}>
        {near.map((n) => (
          <li key={n.stop.id}>
            <a href={`/stations/${n.stop.id}`}>
              <span>{n.stop.name}</span> <span aria-hidden="true">·</span> <span className={s.mi}>{miles(n.metres)}</span>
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
    </>
  );
}

/**
 * Station and place finder. Station names filter as you type; under them, places from the gazetteer (fetched on the
 * first keystroke, never bundled) with their nearest stations in a straight line. "Use my location" asks for the
 * position only on a click and keeps it nowhere. The list is plain links and the form GETs ?q=, so it works without script.
 */
export default function StationSearchIsland({ stations }: Props) {
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<({ places: Place[] } & Query) | "loading" | "failed" | null>(null);
  const [located, setLocated] = useState<Located>({ state: "idle" });
  const stops = caltrainStops(stations);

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
    Promise.all([locate(), loadQuery()]).then(
      ([at, { nearestStops }]) => setLocated({ state: "found", near: nearestStops(at, stops, 3) }), // the position itself goes no further
      // `locate` rejects with a code; anything else is the matcher's chunk failing to load, which is the network's doing.
      (error: LocateError | Error) => setLocated({ state: "error", error: typeof error === "string" ? error : "offline" }),
    );
  };
  // One status element, always mounted (screen readers miss one that appears together with its text): it hears the
  // result as it arrives, the nearest station or why there isn't one.
  const nearest = located.state === "found" ? located.near[0] : undefined;
  const status = located.state === "error" ? LOCATE_COPY[located.error]
    : located.state === "asking" ? "Finding your location…"
    : located.state === "found" ? (nearest ? `Nearest station to you: ${nearest.stop.name}, ${miles(nearest.metres)}.` : "No station found.")
    : "";

  const needle = q.trim().toLowerCase();
  const shown = needle ? stations.filter((x) => x.name.toLowerCase().includes(needle)) : stations;
  const zones = [...new Set(shown.map((x) => x.zone))];
  const loaded = typeof places === "object" && places !== null ? places : null;
  const found = needle && loaded ? loaded.matchPlaces(needle, loaded.places, 5) : [];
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
          {located.near[0] && located.near[0].metres > FAR_METRES ? <p className={s.meta}>You’re a long way from the Caltrain line.</p> : null}
          <Nearby near={located.near} label="Nearest stations, straight-line" />
          <p className={s.fine}>Your location stays on this device and isn’t saved.</p>
        </section>
      ) : null}
      <p className={s.count} aria-live="polite">{count}</p>
      {zones.map((z) => (
        <section key={z} aria-labelledby={`zone-${z}`} className={s.zone}>
          <h2 id={`zone-${z}`} className="ct-text-label">Zone {z}</h2>
          <ul className={s.list}>
            {shown.filter((x) => x.zone === z).map((x) => <li key={x.id}><a href={`/stations/${x.id}`}><span data-vt="station">{x.name}</span></a></li>)}
          </ul>
        </section>
      ))}
      {found.length ? (
        <section aria-labelledby="places" className={s.zone}>
          <h2 id="places" className="ct-text-label">Places</h2>
          <ul className={s.places}>
            {found.map((p) => (
              <li key={`${p.kind}:${p.name}:${p.lat}:${p.lon}`} className={s.card}>
                <h3 className={s.placeName}>{p.name}</h3>
                <p className={s.meta}>{KIND[p.kind]}{p.city ? ` · near ${p.city}` : ""}</p>
                <Nearby near={loaded!.nearestStops(p, stops, 3)} label="Nearest stations, straight-line" />
              </li>
            ))}
          </ul>
          <p className={s.fine}>Places from OpenStreetMap and US Census ZIP areas. Distances are straight-line.</p>
        </section>
      ) : null}
      {needle && places === "failed" ? <p className={s.count}>{shown.length ? "" : `No station matches “${q}”. `}Places need a connection the first time.</p> : null}
      {needle && !shown.length && loaded && !found.length ? (
        <p className={s.count}>No station or place matches “{q}”. Street addresses aren’t searchable yet; try a city, neighbourhood, ZIP code or landmark.</p>
      ) : null}
    </div>
  );
}
