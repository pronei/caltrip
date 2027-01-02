import { SYSTEM_NAME } from "@caltrip/data/network";
import { Icon, LogoWell, Provenance, SystemTile } from "@caltrip/ui";
import type { PaneFile } from "../lib/stationPane";
import c from "./PaneConnections.module.css";
import s from "./StationPane.module.css";

/**
 * Where a rider can change here: the other systems' stations, each a button that opens it in this pane, then Caltrain's
 * bus and shuttle routes as the station's page has them.
 */
export function PaneConnections({ file, onStation }: { file: PaneFile; onStation: (id: string) => void }) {
  const { near } = file, routes = file.routes ?? [], also = file.also ?? [];
  if (!near.length && !routes.length && !also.length) return null;
  return (
    <section className={s.section} aria-labelledby="pane-connections">
      <h3 id="pane-connections" className="ct-text-heading">Connections</h3>
      {near.length ? (
        <ul className={s.card} aria-label="Stations to change to">
          {near.map((n) => (
            <li key={n.id}>
              <button type="button" className={`${c.row} ${c.press}`} onClick={() => onStation(n.id)}>
                <SystemTile system={n.system} size={24} />
                <span className={c.words}>
                  <span className={c.name}>{SYSTEM_NAME[n.system]} · {n.name}</span><span className="ct-sr">, </span>
                  <span className={c.what}>Change here{n.lines.length ? `: ${n.lines.join(", ")}` : ""}</span>
                </span>
                <Icon name="chevron-right" size={20} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
      {routes.length || also.length ? <Provenance source="schedule" detail={file.routesNote} /> : null}
    </section>
  );
}
