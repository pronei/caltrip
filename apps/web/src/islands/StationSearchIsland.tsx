import { useEffect, useState } from "react";
import { Search } from "@caltrip/ui";
import s from "./StationSearchIsland.module.css";

type Props = { stations: { id: string; name: string; zone: number }[] };

/** Station finder: filters the list as you type; the list is plain links and the form GETs ?q=, so it works without script. */
export default function StationSearchIsland({ stations }: Props) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const initial = new URLSearchParams(location.search).get("q");
    if (initial) setQ(initial);
    if (location.hash === "#station-search") document.querySelector<HTMLInputElement>("#station-search input")?.focus();
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = needle ? stations.filter((x) => x.name.toLowerCase().includes(needle)) : stations;
  const zones = [...new Set(shown.map((x) => x.zone))];
  return (
    <div className={s.root}>
      <div id="station-search">
        <Search label="Find a station" placeholder="Station name" value={q} onChange={setQ} action="/stations" name="q" onSubmit={() => {
          if (shown.length === 1) location.href = `/stations/${shown[0].id}`;
        }} />
      </div>
      <p className={s.count} aria-live="polite">{needle ? `${shown.length} of ${stations.length} stations` : `${stations.length} stations, San Francisco to Gilroy`}</p>
      {zones.map((z) => (
        <section key={z} aria-labelledby={`zone-${z}`} className={s.zone}>
          <h2 id={`zone-${z}`} className="ct-text-label">Zone {z}</h2>
          <ul className={s.list}>
            {shown.filter((x) => x.zone === z).map((x) => <li key={x.id}><a href={`/stations/${x.id}`}><span data-vt="station">{x.name}</span></a></li>)}
          </ul>
        </section>
      ))}
      {!shown.length ? <p className={s.count}>No station matches “{q}”.</p> : null}
    </div>
  );
}
