import { LogoWell, Provenance } from "@caltrip/ui";
import type { PaneFile } from "../lib/stationPane";
import c from "./PaneConnections.module.css";
import s from "./StationPane.module.css";

/** Where a rider can change here: Caltrain's bus and shuttle routes, as the station's page has them. */
export function PaneConnections({ file }: { file: PaneFile }) {
  const routes = file.routes ?? [], also = file.also ?? [];
  if (!routes.length && !also.length) return null;
  return (
    <section className={s.section} aria-labelledby="pane-connections">
      <h3 id="pane-connections" className="ct-text-heading">Connections</h3>
      {routes.length ? (
        <ul className={s.card} aria-label="Buses and shuttles">
          {routes.map((r) => (
            <li key={`${r.name}-${r.summary}`} className={c.row}>
              <LogoWell abbr={r.abbr} />
              <span className={c.words}>
                {r.href ? <a className={c.name} href={r.href} rel="external">{r.name}</a> : <span className={c.name}>{r.name}</span>}
                <span className={c.what}>{r.summary}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {also.length ? <p>Also: {also.map((a, i) => <span key={a.label}>{i ? ", " : ""}{a.href ? <a href={a.href} rel="external">{a.label}</a> : a.label}</span>)}.</p> : null}
      <Provenance source="schedule" detail={file.routesNote} />
    </section>
  );
}
