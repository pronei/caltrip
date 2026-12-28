// The stations of the one system that is on (any but Caltrain, whose list is always there): by line, in the order each
// line runs, each a button that brings the station to the middle of the map (only its words where the map couldn't load). A station says, in words beside its
// mark, the other lines of its system that stop there and the other systems a rider can change to; its mark is the
// kit's ConnectionMark, as Caltrain's stations have, heavier where lines meet. From /map/network.json, so the list
// comes with the map, not before it.
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { ConnectionMark } from "@caltrip/ui";
import type { CSSProperties } from "react";
import { cx } from "../../map/format";
import type { LngLat } from "../../map/model";
import { changeFor } from "../labels";
import { byKeyName, swatchColor } from "../network";
import type { PageNetwork } from "../server";
import p from "./pane.module.css";

export type SystemStationsProps = {
  system: SystemId;
  network: PageNetwork;
  /** Bring this place to the middle of the map; absent when there is no map to move, and the stations are then only words. */
  onStop?(at: LngLat): void;
};

/** "Also J, K and L", the other lines of the system that stop at a station. */
const also = (names: string[]) => `Also ${names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;

export function SystemStations({ system, network, onStop }: SystemStationsProps) {
  const lines = network.lines.map((line, index) => ({ line, index })).filter((l) => l.line.system === system && l.line.stops?.length).sort((a, b) => byKeyName(a.line, b.line));
  if (!lines.length) return null;
  const name = SYSTEM_NAME[system];
  return (
    <nav className={p.sec} aria-labelledby="bay-system-stations" data-system-stations={system}>
      <h3 id="bay-system-stations" className={cx(p.label, "ct-text-label")}>{name} stations</h3>
      <p className={p.stationsNote}>By line, in the order each line runs.{onStop ? " Choose a station to see it on the map." : ""}</p>
      {lines.map(({ line, index }) => {
        const stops = line.stops.flatMap((i) => network.stations[i] ?? []);
        return (
          <details key={line.id} className={p.lineGroup} style={{ "--line": swatchColor(system, line.color) } as CSSProperties}>
            <summary className={p.lineHead}>
              <span className={p.lineSwatch} aria-hidden="true" />
              <span className={p.lineName}>{line.name}</span>
              <span className={p.lineCount}>{stops.length} stops</span>
            </summary>
            <ol className={cx(p.stations, p.lineStations)}>
              {stops.map((st, k) => {
                const others = [...new Set(st.on.map(([i]) => i))].filter((i) => i !== index).map((i) => network.lines[i]).filter(Boolean).sort(byKeyName);
                const note = [others.length ? also(others.map((l) => l.name)) : "", st.change.length ? changeFor(st.change) : ""].filter(Boolean).join(" · ");
                const meets = others.length > 0 || st.change.length > 0;
                const row = (
                  <>
                    <span className={p.stMark}><ConnectionMark systems={st.change} express={others.length > 0} size={meets ? 24 : 18} /></span>
                    <span>
                      <span className={p.stName}>{st.name}</span>
                      {note ? (
                        <span className={p.stSub}>
                          <span className="ct-sr">, </span>
                          {others.map((l) => <i key={l.id} className={p.lineDot} style={{ background: swatchColor(system, l.color) }} aria-hidden="true" />)}
                          {note}
                        </span>
                      ) : null}
                    </span>
                  </>
                );
                return (
                  <li key={`${st.id}-${k}`}>
                    {onStop ? <button type="button" className={cx(p.st, p.stButton, meets && p.stExpress)} onClick={() => onStop(st.at)}>{row}</button>
                      : <span className={cx(p.st, meets && p.stExpress)}>{row}</span>}
                  </li>
                );
              })}
            </ol>
          </details>
        );
      })}
    </nav>
  );
}
