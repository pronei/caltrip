// The strip (WP31, board 26; the canvas's "StopStrip", built here; the file is LineStrip because ./strip.ts holds its
// rows and a disk that ignores case can't keep Strip.tsx beside it): in the Lines pane, one line stop by stop, the
// keyboard's and the screen reader's way to every mark on the diagram. A real <select> labelled "Line" chooses the
// line (every line, grouped by system; a switched-off system's group disabled and saying so). Its stops follow in the
// line's order down a stroke of its colour: a Caltrain stop is the link to its Area it is in the stations list, with
// its Express badge and note; another system's stop is a button that picks the station, followed by Chips for the
// other lines of its system that stop there ("Show this stop on the Green line"). Three or more quiet street stops
// fold into one row, a plain disclosure. It rides in the Lines view's lazy part (./live.tsx): no first script holds it.
import type { SystemId } from "@caltrip/data/network";
import { Chip } from "@caltrip/ui";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import { lineLabel, lineSaid } from "../lineLabel";
import type { SystemsOn } from "../systems";
import { intoList, share, type LinesKit, type LinesLive, type Shared } from "./lines";
import type { DiagramLine, DiagramModel } from "./model";
import { colorOf } from "./StationCard";
import { lineAfterPick, lineInWords, quiet, stripRows, type StripRow } from "./strip";
import c from "./Strip.module.css";

/** The systems in the chooser's order (the key's and the canvas's), Caltrain first. */
const ORDER: SystemId[] = ["caltrain", "bart", "vta", "muni", "ferry", "rail"];
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

export type StripProps = {
  model: DiagramModel;
  live: LinesLive;
  kit: LinesKit;
  shared: Shared;
  /** The systems switched on: a system that is off keeps its group in the chooser, disabled. */
  systems: SystemsOn;
  off?: ReadonlySet<string>;
};

/** The line the strip shows: the one chosen, if the model has it, else Caltrain. */
export function shownLine(m: DiagramModel, chosen: string | null): DiagramLine {
  return m.lines.find((l) => l.id === chosen) ?? m.lines.find((l) => l.id === "caltrain") ?? m.lines[0]!;
}

export function Strip({ model, live, kit, shared, systems }: StripProps) {
  const line = shownLine(model, shared.line);
  const label = lineLabel(line);
  const stations = new Map(model.stations.map((s) => [s.id, s]));
  const stops = line.stops.map((s) => model.stations[s.station]!.id);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** A stop chosen on another line by its chip: shown and focused once the strip has that line. */
  const focusAfter = useRef<string | null>(null);
  const listEl = useRef<HTMLOListElement>(null);

  // The line follows a pick: a train's own line; a station's, if the line shown doesn't stop there.
  const pickLine = live.pick ? live.vehicles?.find((v) => v.id === live.pick)?.line : undefined;
  useEffect(() => {
    if (!live.pick && !live.stop) return;
    const next = lineAfterPick(model, shared.line, { line: pickLine, station: live.stop ?? undefined });
    if (next !== line.id) share({ line: next });
    // On a new pick only: the rider may choose another line while it holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.pick, live.stop, pickLine]);

  useLayoutEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    const row = listEl.current?.querySelector<HTMLElement>(`[data-stop-row="${CSS.escape(id)}"]`);
    if (row) {
      row.focus({ preventScroll: true });
      intoList(row);
    }
  });

  const caltrain = new Map(live.stations.map((s) => [s.id, s]));
  const rows = stripRows(stops, [], { canFold: (id) => Boolean(stations.get(id) && quiet(stations.get(id)!)), keep: new Set(live.stop ? [live.stop] : []) });

  /** Focus on a stop's row rings its mark on the diagram. */
  const ringStop = (id: string | null) => (e: FocusEvent) => {
    if (id === null && (e.relatedTarget as Element | null)?.closest?.("[data-stop-row]")) return;
    share({ ringStop: id });
  };

  const stopRow = (id: string) => {
    const st = stations.get(id);
    if (!st) return null;
    if (st.system === "caltrain") {
      const ms = caltrain.get(id);
      const changes = live.interchanges[id] ?? [];
      const note = [changes.length ? kit.changeFor(changes) : "", ms?.days === "weekends" ? "Weekends only" : ms?.days === "weekdays" ? "Weekdays only" : ""].filter(Boolean).join(" · ");
      const express = Boolean(ms?.express);
      return (
        <li key={id} className={c.row}>
          <a href={`/map/${id}/`} className={cx(c.stop, express ? c.express : c.small)} data-stop-row={id} onFocus={ringStop(id)} onBlur={ringStop(null)}>
            <span className={c.mark} aria-hidden="true"><kit.ConnectionMark systems={changes} express={express} size={express ? 24 : 18} /></span>
            <span>
              <span className={c.nameRow}>
                <span className={c.name}>{ms?.name ?? st.name}</span>
                {express ? <><span className="ct-sr">, </span><kit.ServiceBadge service="express" /></> : null}
              </span>
              {note ? <span className={c.sub}><span className="ct-sr">, </span>{note}</span> : null}
            </span>
          </a>
        </li>
      );
    }
    const others = st.lines.filter((l) => l !== line.id).map((l) => model.lines.find((x) => x.id === l)).filter((l): l is DiagramLine => Boolean(l && l.system === st.system));
    const picked = live.stop === id;
    const note = st.change.length ? `${kit.changeFor(st.change)}.` : "";
    return (
      <li key={id} className={c.row}>
        <button
          type="button"
          className={cx(c.stop, st.rank === 2 && c.small)}
          aria-pressed={picked}
          data-stop-row={id}
          onFocus={ringStop(id)}
          onBlur={ringStop(null)}
          onClick={(e) => {
            share({ from: e.currentTarget });
            live.onStop(picked ? null : id, st.name);
          }}
        >
          <span className={c.mark} aria-hidden="true"><span className={c.dot} /></span>
          <span>
            <span className={c.name}>{st.name}</span>
            {note ? <span className={c.sub}><span className="ct-sr">. </span>{note}</span> : null}
            {others.length ? <span className="ct-sr"> Also on: {others.map(lineLabel).join(", ")}.</span> : null}
          </span>
        </button>
        {others.length ? (
          <div className={c.also} role="group" aria-label={`${st.name}, also on`}>
            {others.map((o) => (
              <Chip
                key={o.id}
                label={lineLabel(o)}
                name={`Show this stop on the ${lineInWords(o.system, lineLabel(o))}`}
                color={colorOf(o)}
                onPress={() => {
                  focusAfter.current = id;
                  share({ line: o.id });
                }}
              />
            ))}
          </div>
        ) : null}
      </li>
    );
  };

  /** A fold: one row saying how many and from where to where, a plain disclosure; open, its stops follow it. */
  const foldRow = (r: Extract<StripRow, { kind: "fold" }>) => {
    const first = stations.get(r.stations[0]!)!, last = stations.get(r.stations.at(-1)!)!;
    const open = opened.has(first.id);
    return [
      <li key={`fold:${first.id}`} className={c.row}>
        <button
          type="button"
          className={c.fold}
          aria-expanded={open}
          data-fold={first.id}
          onClick={() => setOpened((was) => {
            const next = new Set(was);
            if (open) next.delete(first.id);
            else next.add(first.id);
            return next;
          })}
        >
          <span className={c.mark} aria-hidden="true"><span className={c.foldMark} /></span>
          <span><span className={c.mono}>{r.stations.length}</span> stops, {first.name} to {last.name}</span>
        </button>
      </li>,
      ...(open ? r.stations.map(stopRow) : []),
    ];
  };

  return (
    <section className={c.strip} aria-labelledby="lines-strip-head" data-strip={line.id}>
      <label className={`${c.label} ct-text-label`} htmlFor="lines-line">Line</label>
      <select id="lines-line" className={c.select} value={line.id} onChange={(e) => share({ line: e.currentTarget.value })}>
        {ORDER.map((sys) => {
          const these = model.lines.filter((l) => l.system === sys);
          if (!these.length) return null;
          const name = live.words.systemName[sys];
          return (
            <optgroup key={sys} label={systems[sys] ? name : `${name} (switched off)`} disabled={!systems[sys]}>
              {these.map((l) => <option key={l.id} value={l.id}>{lineSaid(l)}</option>)}
            </optgroup>
          );
        })}
      </select>
      {/* Where focus goes when a pick with no row here is let go (islands/BayMap.tsx › onPick). */}
      <h3 id="lines-strip-head" className={c.head} tabIndex={-1} data-after-pick="">
        <span className={c.headDot} style={{ background: colorOf(line) }} aria-hidden="true" />
        {lineInWords(line.system, label)}
      </h3>
      <ol ref={listEl} className={cx(c.stops, line.system === "ferry" && c.dashed)} style={{ "--line": colorOf(line) } as CSSProperties} data-line-stops={line.id}>
        {rows.map((r) => (r.kind === "stop" ? stopRow(r.station) : r.kind === "fold" ? foldRow(r) : null))}
      </ol>
    </section>
  );
}
