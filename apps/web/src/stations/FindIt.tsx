import type { PaneFile } from "../lib/stationPane";
import s from "./StationPane.module.css";

/** Where the station is: two map links, its coordinates, and Caltrip's own map. A picture of the place goes above the links when there is one. */
export function FindIt({ file }: { file: PaneFile }) {
  const [lon, lat] = file.at, at = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  // A stop on no line's list isn't on the Lines view, which would only say so, and a region may not have that view.
  const map = file.system === "caltrain" ? { href: `/map/${file.id}/platforms`, words: `${file.name} platforms on the live map` }
    : file.stop ? { href: file.stop, words: "On the Lines map" } : null;
  return (
    <section className={s.section} aria-labelledby="pane-find">
      <h3 id="pane-find" className="ct-text-heading">Find it</h3>
      <p className={s.links}>
        <a className="ct-more" rel="external noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${at}`}>Open in Google Maps</a>
        <a className="ct-more" rel="external noreferrer" href={`https://maps.apple.com/?ll=${at}&q=${encodeURIComponent(file.name)}`}>Apple Maps</a>
        <span className={s.at}><span className="ct-sr">Latitude and longitude: </span>{lat.toFixed(4)}, {lon.toFixed(4)}</span>
      </p>
      {map ? <p className={s.links}><a className="ct-more" href={map.href}>{map.words}</a></p> : null}
    </section>
  );
}
