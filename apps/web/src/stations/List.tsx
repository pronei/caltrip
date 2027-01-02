import type { CSSProperties } from "react";
import { Component, memo, type ReactNode } from "react";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { move, reducedMotion, SystemTile } from "@caltrip/ui";
import { systemInWords } from "../lib/system";
import type { ListStation, StationsList } from "../lib/stationsList";
import { match, NOUN, sectionsOf, type Group } from "./model";
import { plainClick } from "./pane";
import s from "./List.module.css";

/** "BART", "BART and VTA light rail", "J, K and L". */
const and = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** A station's name, with the letters that match what was typed marked by weight and an underline. */
function Name({ station, q }: { station: ListStation; q: string }) {
  const cut = match(station, q);
  return (
    <span className={s.name} data-vt={station.system === "caltrain" ? "station" : undefined}>
      {cut ? <>{cut[0]}<mark>{cut[1]}</mark>{cut[2]}</> : station.name}
    </span>
  );
}

/** One station on one line: its name (its system's mark is on the system's head), where a rider can change, its other lines, and Caltrain's zone. */
function StationLink({ list, index, line, q, onOpen }: { list: StationsList; index: number; line: number | null; q: string; onOpen: ListProps["onOpen"] }) {
  const station = list.stations[index]!;
  const others = line === null ? [] : list.lines.filter((l, i) => i !== line && l.stops.includes(index));
  const fact = station.unserved ? "No regular service" : station.zone ? `Zone ${station.zone}` : "";
  return (
    <a href={station.href} className={s.row} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); onOpen(index, e.currentTarget); } }}>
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

type At = { left: number; top: number };
/** Every row and head on the page that isn't on its way out, by its key. */
const parts = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-carry]:not([data-leaving])")];
const near = (at: At) => at.top > -innerHeight && at.top < 2 * innerHeight;

/**
 * Shunt's middle beat: when the groups change, what stays Carries from where it is to its new place, as the kit's
 * `carry` does. Its own, because `carry` measures and moves one element at a time, and each move makes the browser lay
 * the page out again before the next measure: with hundreds of rows that froze the page. Here every place is read, then
 * every move starts, and only what starts or ends within a screen of the viewport moves; the rest land at once. A
 * class, because only a class is told just before the page changes.
 */
class Carried extends Component<{ groups: Group[]; children: ReactNode }> {
  root: HTMLDivElement | null = null;
  moves: Animation[] = [];
  attach = (el: HTMLDivElement | null) => { this.root = el; };
  getSnapshotBeforeUpdate(before: { groups: Group[] }): Map<string, At> | null {
    if (before.groups === this.props.groups || !this.root || reducedMotion()) return null;
    return new Map(parts(this.root).map((el) => [el.dataset.carry!, el.getBoundingClientRect()]));
  }
  componentDidUpdate(_props: unknown, _state: unknown, was: Map<string, At> | null) {
    if (!was || !this.root) return;
    for (const m of this.moves) m.cancel(); // `was` is where each one had got to
    const go = parts(this.root).flatMap((el) => {
      const from = was.get(el.dataset.carry!);
      if (!from) return [];
      const to = el.getBoundingClientRect(), x = from.left - to.left, y = from.top - to.top;
      return Math.hypot(x, y) >= 1 && (near(from) || near(to)) ? [{ el, x, y }] : [];
    });
    this.moves = go.flatMap(({ el, x, y }) => move(el, { transform: "none" }, { from: { transform: `translate(${x}px, ${y}px)` }, curve: "glide", px: Math.hypot(x, y) }) ?? []);
  }
  render() {
    return <div ref={this.attach} className={s.list}>{this.props.children}</div>;
  }
}

type ListProps = { list: StationsList; groups: Group[]; q: string; /** Keys of rows, groups and systems, from useShunt. */ leaving: ReadonlySet<string>; arriving: ReadonlySet<string>;
  /** A plain click on a row: its station, as an index into the list's, and the link itself. Any other click follows the link. */
  onOpen: (station: number, row: HTMLAnchorElement) => void;
};

const Count = ({ n, noun }: { n: number; noun: string }) => <p className={s.count}><span className={s.figure}>{n}</span> {noun}{n === 1 ? "" : "s"}</p>;

/**
 * Stations by system, and in a system by line: each line one list in travel order, its rows hanging on the line. A
 * station on three lines is in three lists, and once in its system's count. A system's one line has no head of its own.
 */
export const List = memo(function List({ list, groups, q, leaving, arriving, onOpen }: ListProps) {
  const beat = (key: string) => (leaving.has(key) ? { "data-leaving": "", inert: true, className: "ct-depart" } : arriving.has(key) ? { className: "ct-arrive" } : {});
  const rows = (g: Group) => (
    <ul className={s.rows} data-line={g.line === null ? undefined : ""} style={g.line === null ? undefined : ({ "--line": list.lines[g.line]!.color } as CSSProperties)}>
      {g.rows.map((r) => (
        <li key={r.key} data-row={r.key} data-carry={r.key} {...beat(r.key)}>
          <StationLink list={list} index={r.station} line={g.line} q={q} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
  return (
    <Carried groups={groups}>
      {sectionsOf(list, groups).map((x) => (
        <section key={x.key} aria-label={SYSTEM_NAME[x.system]} data-solo={x.solo ? "" : undefined}>
          <div data-carry={x.key} {...beat(x.key)}><div className={s.system}>
            <SystemTile system={x.system} size={32} />
            <h2 className="ct-text-title">{SYSTEM_NAME[x.system]}</h2>
            <p className={s.note}>{x.note}</p>
            <Count n={x.stations} noun={NOUN[x.system]} />
          </div></div>
          {x.solo ? rows(x.groups[0]!) : (
            <div className={s.lines}>
              {x.groups.map((g) => (
                <div key={g.key} role="group" aria-label={`${SYSTEM_NAME[x.system]} · ${g.title}`}>
                  <div data-carry={g.key} {...beat(g.key)}><div className={s.head}>
                    {g.line === null ? null : <span className={s.dot} data-large="" style={{ "--line": list.lines[g.line]!.color } as CSSProperties} aria-hidden="true" />}
                    <h3 className="ct-text-heading">{g.title}</h3>
                    <Count n={g.rows.length} noun={NOUN[x.system]} />
                    <p className={s.note}>{g.note}</p>
                  </div></div>
                  {rows(g)}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </Carried>
  );
});
