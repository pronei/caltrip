import type { CSSProperties } from "react";
import { memo } from "react";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { SystemTile } from "@caltrip/ui";
import { systemInWords } from "../lib/system";
import type { ListStation, StationsList } from "../lib/stationsList";
import { hit, NOUN, type Group } from "./model";
import s from "./List.module.css";

/** "BART", "BART and VTA light rail", "J, K and L". */
const and = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** A station's name, with the letters that match what was typed marked by weight and an underline. */
function Name({ station, q }: { station: ListStation; q: string }) {
  const cut = hit(station.name, q);
  return (
    <span className={s.name} data-vt={station.system === "caltrain" ? "station" : undefined}>
      {cut ? <>{cut[0]}<mark>{cut[1]}</mark>{cut[2]}</> : station.name}
    </span>
  );
}

/** One station on one line: its system's mark, its name, where a rider can change, its other lines, and Caltrain's zone. */
function StationLink({ list, index, line, q }: { list: StationsList; index: number; line: number | null; q: string }) {
  const station = list.stations[index]!;
  const others = line === null ? [] : list.lines.filter((l, i) => i !== line && l.stops.includes(index));
  const fact = station.unserved ? "No regular service" : station.zone ? `Zone ${station.zone}` : "";
  return (
    <a href={station.href} className={s.row}>
      <SystemTile system={station.system} size={24} />
      <span className="ct-sr">{SYSTEM_NAME[station.system]}: </span>
      <Name station={station} q={q} />
      <span className={s.meta}>
        {station.change.length ? (
          <span className={s.change}>
            <span className="ct-sr">, change for {and(station.change.map(systemInWords))}</span>
            {station.change.map((x: SystemId) => <SystemTile key={x} system={x} size={20} />)}
          </span>
        ) : null}
        {others.length ? (
          <span className={s.others}>
            <span className="ct-sr">, also {and(others.map((l) => l.label))}</span>
            {others.map((l) => <span key={l.id} className={s.dot} style={{ "--line": l.color } as CSSProperties} aria-hidden="true" />)}
          </span>
        ) : null}
        {fact ? <span><span className="ct-sr">, </span>{fact}</span> : null}
      </span>
    </a>
  );
}

/** Stations by line: each line a group in travel order, its rows hanging on the line. A station on three lines is in three groups. */
export const List = memo(function List({ list, groups, q }: { list: StationsList; groups: Group[]; q: string }) {
  return (
    <div className={s.list}>
      {groups.map((g) => {
        const line = g.line === null ? null : list.lines[g.line]!;
        const noun = NOUN[line?.system ?? list.stations[g.rows[0]!.station]!.system];
        return (
          <section key={g.key} aria-label={g.title}>
            <div className={s.head}>
              {line ? <span className={s.dot} data-large="" style={{ "--line": line.color } as CSSProperties} aria-hidden="true" /> : null}
              <h2 className="ct-text-title">{g.title}</h2>
              {g.note ? <p className={s.note}>{g.note}</p> : null}
              <p className={s.count}><span className={s.figure}>{g.rows.length}</span> {noun}{g.rows.length === 1 ? "" : "s"}</p>
            </div>
            <ul className={s.rows} data-line={line ? "" : undefined} style={line ? ({ "--line": line.color } as CSSProperties) : undefined}>
              {g.rows.map((r) => (
                <li key={r.key} data-row={r.key}>
                  <StationLink list={list} index={r.station} line={g.line} q={q} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
});
