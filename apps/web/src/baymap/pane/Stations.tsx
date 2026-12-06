// The stations, San Francisco to Gilroy: each a link to its Area, its mark on a line drawn down the list. Express stops
// read three ways at once: the mark, the name in bold, and the kit's Express badge. What the marks mean is in
// Caltrain's card under On the map, so there is no key here.
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { ConnectionMark, ServiceBadge } from "@caltrip/ui";
import { cx } from "../../map/format";
import type { MapStation } from "../../map/model";
import { shortcutPath } from "../camera";
import p from "./pane.module.css";

/**
 * Stanford, in the published GTFS between Palo Alto and California Avenue, has trains only on event days, so the map
 * has no place for it (map/server.ts mapStations) and no Area view. It is listed, muted, and not a link.
 */
const EVENT_ONLY = { after: "palo-alto", id: "stanford", name: "Stanford", note: "Event days only · no Area view" };

/** "ACE and Capitol Corridor" are the regional rail at Caltrain's stations (Santa Clara, San Jose Diridon). */
const changeName = (id: SystemId) => (id === "rail" ? "ACE and Capitol Corridor" : SYSTEM_NAME[id]);

/** "Change for BART", "Change for VTA light rail, ACE and Capitol Corridor", "Weekdays only". */
export function stationNote(st: MapStation, systems: SystemId[]): string {
  return [
    systems.length ? `Change for ${systems.map(changeName).join(", ")}` : "",
    st.days === "weekends" ? "Weekends only" : st.days === "weekdays" ? "Weekdays only" : "",
  ].filter(Boolean).join(" · ");
}

export function Stations({ stations, interchanges }: { stations: MapStation[]; interchanges: Record<string, SystemId[]> }) {
  const listsStanford = stations.some((st) => st.id === EVENT_ONLY.id);
  return (
    <nav className={p.sec} aria-labelledby="bay-stations" data-stations="">
      <h3 id="bay-stations" className={cx(p.label, "ct-text-label")}>Stations, San Francisco to Gilroy</h3>
      <p className={p.stationsNote}>What each station mark means is in Caltrain’s card, under On the map.</p>
      <ol className={p.stations}>
        {stations.map((st) => {
          const systems = interchanges[st.id] ?? [];
          const note = stationNote(st, systems);
          const row = (
            <li key={st.id}>
              <a href={shortcutPath("area", st.id)} className={cx(p.st, st.express && p.stExpress)}>
                <span className={p.stMark}><ConnectionMark systems={systems} express={st.express} size={24} /></span>
                <span>
                  <span className={p.stRow}>
                    <span className={p.stName}>{st.name}</span>
                    {st.express ? <><span className="ct-sr">, </span><ServiceBadge service="express" /></> : null}
                  </span>
                  {note ? <span className={p.stSub}><span className="ct-sr">, </span>{note}</span> : null}
                </span>
              </a>
            </li>
          );
          if (st.id !== EVENT_ONLY.after || listsStanford) return row;
          return [
            row,
            <li key={EVENT_ONLY.id}>
              <span className={cx(p.st, p.stMuted)}>
                <span className={p.stMark}><ConnectionMark size={18} /></span>
                <span>
                  <span className={p.stName}>{EVENT_ONLY.name}</span>
                  <span className={p.stSub}><span className="ct-sr">, </span>{EVENT_ONLY.note}</span>
                </span>
              </span>
            </li>,
          ];
        })}
      </ol>
    </nav>
  );
}
