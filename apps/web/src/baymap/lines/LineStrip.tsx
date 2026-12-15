// The strip (WP31, board 26; the canvas's "StopStrip", built here; the file is LineStrip because ./strip.ts holds its
// rows and a disk that ignores case can't keep Strip.tsx beside it): in the Lines pane, one line stop by stop, the
// keyboard's and the screen reader's way to every mark on the diagram. A real <select> labelled "Line" chooses the
// line (every line, grouped by system; a switched-off system's group disabled and saying so). Its stops follow in the
// line's order down a stroke of its colour: a Caltrain stop is the link to its Area it is in the stations list, with
// its Express badge and note; another system's stop is a button that picks the station, followed by Chips for the
// other lines of its system that stop there ("Show this stop on the Green line"). Three or more quiet street stops
// fold into one row, a plain disclosure. It rides in the Lines view's lazy part (./live.tsx): no first script holds it.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { Chip, ConnectionMark, ServiceBadge, Skeleton } from "@caltrip/ui";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import type { MapVehicle } from "../../map/model";
import { lineLabel, lineSaid } from "../lineLabel";
import type { SystemsOn } from "../systems";
import { intoList, share, type LinesKit, type LinesLive, type Shared } from "./lines";
import type { DiagramLine, DiagramModel } from "./model";
import { colorOf } from "./StationCard";
import { lineAfterPick, lineInWords, quiet, rowWords, stripRows, type StripRow, type StripTrain } from "./strip";
import c from "./Strip.module.css";

/** A Caltrain train as the strip places it: `between` holds the two stops, the same one twice while it stands. */
export function caltrainPlace(t: Pick<MapVehicle, "train" | "between" | "direction">): StripTrain {
  const [a, b] = t.between;
  return a === b ? { id: String(t.train), standing: a, reverse: t.direction === "nb" } : { id: String(t.train), prev: a, next: b, reverse: t.direction === "nb" };
}

/** Another system's train as the strip places it: where the view says it stands, or the stops it is between. */
export function otherPlace(v: NetworkVehicle): StripTrain {
  return { id: v.id, standing: v.standing, prev: v.prev?.station, next: v.next?.station, reverse: v.reverse };
}

/** Whether the page has heard enough to count a line's trains: the stream has answered (Caltrain's timetable needs none). */
export function counted(heard: LinesLive["heard"], system: SystemId): boolean {
  return heard === "answered" || heard === "stale" || heard === "old" || (system === "caltrain" && heard !== "waiting");
}

/**
 * What the strip says with no train on the line, once the page has heard: a silent system has no live data, so none
 * is placed; otherwise there are none on it now. Null while there are trains, or before the page has heard.
 */
export function emptySaid(system: SystemId, systemName: string, silent: boolean): string {
  if (silent) return `No live data from ${systemName} right now, so no ${system === "ferry" ? "boats are" : "trains are"} placed. Its stops are below.`;
  return system === "ferry" ? "No boats on this route right now" : "No trains on this line right now";
}

const countSaid = (system: SystemId, n: number) => (system === "ferry" ? (n === 1 ? "boat" : "boats") : n === 1 ? "train" : "trains");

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

  // The trains on the line: Caltrain's as the island reads them, another system's from the network view. None is
  // invented: a line with no vehicles in the view has no train rows.
  const isCaltrain = line.system === "caltrain";
  const heard = counted(live.heard, line.system);
  const ours = isCaltrain ? live.caltrain : [];
  const theirs = isCaltrain ? [] : (live.vehicles ?? []).filter((v) => v.line === line.id);
  const byId = new Map<string, MapVehicle | NetworkVehicle>([...ours.map((t) => [String(t.train), t] as const), ...theirs.map((v) => [v.id, v] as const)]);
  const placed = heard ? [...ours.map(caltrainPlace), ...theirs.map(otherPlace)] : [];
  const rows = stripRows(stops, placed, { canFold: (id) => Boolean(stations.get(id) && quiet(stations.get(id)!)), keep: new Set(live.stop ? [live.stop] : []) });
  const trainRows = rows.filter((r) => r.kind === "train").length;
  const status = live.status?.find((s) => s.system === line.system);
  const silent = !isCaltrain && Boolean(status && !status.vehicles);
  const systemName = live.words.systemName[line.system];

  // A pick made on the diagram brings its row into the list's view; focus stays where it is. Not one made at peek: the
  // sheet was raised to its card (./lines.tsx › onTrain), and the list stays there.
  useEffect(() => {
    if (!live.pick || shared.atCard === live.pick || listEl.current?.contains(document.activeElement)) return;
    const row = listEl.current?.querySelector<HTMLElement>(`[data-train-row="${CSS.escape(live.pick)}"]`);
    if (row) intoList(row);
  }, [live.pick, line.id, shared.atCard]);

  /** Focus on a stop's row rings its mark on the diagram. */
  const ringStop = (id: string | null) => (e: FocusEvent) => {
    if (id === null && (e.relatedTarget as Element | null)?.closest?.("[data-stop-row]")) return;
    share({ ringStop: id });
  };
  /** ...and a train's row its train's (TrainList's buttons inside a row too: focus bubbles). */
  const ringTrain = {
    onFocus: (e: FocusEvent) => share({ ring: (e.target as Element).closest<HTMLElement>("[data-train-row]")?.dataset.trainRow ?? null }),
    onBlur: (e: FocusEvent) => {
      if ((e.relatedTarget as Element | null)?.closest?.("[data-train-row]")) return;
      share({ ring: null });
    },
  };
  const pickTrain = (id: string | null, from: HTMLElement | null) => {
    share({ from });
    live.onPick(id);
  };

  const trainRow = (r: Extract<StripRow, { kind: "train" }>) => {
    const t = byId.get(r.id);
    if (!t) return null;
    if ("train" in t) {
      // Caltrain's row is the Bay pane's (pane/TrainsNow.tsx), each saying its direction.
      return (
        <li key={`train:${r.id}`} className={cx(c.row, c.caltrainRow)} data-standing={r.standing ? "" : undefined} {...ringTrain}>
          <kit.TrainList
            corridor={live.corridor}
            trains={[t]}
            picked={live.pick === r.id ? { kind: "train", train: t } : { kind: "none" }}
            onPick={(id) => pickTrain(id, listEl.current?.querySelector<HTMLElement>(`[data-train-row="${CSS.escape(r.id)}"]`) ?? null)}
            now={live.now}
            direction
          />
        </li>
      );
    }
    const v = t;
    const lineName = lineInWords(line.system, label);
    // Its feed as the island's own card has it: the status row's, else 511.
    const feed = live.status?.find((x) => x.system === v.system)?.feed ?? "511";
    const parts = live.words.otherTrainParts(v, live.words.stationName, live.words.lineOf, feed, live.now);
    const w = rowWords(lineName, v, parts);
    const on = live.pick === v.id;
    return (
      <li key={`train:${r.id}`} className={c.row} data-standing={r.standing ? "" : undefined}>
        <button
          type="button"
          className={c.train}
          aria-pressed={on}
          data-train-row={v.id}
          {...ringTrain}
          onClick={(e) => pickTrain(on ? null : v.id, e.currentTarget)}
        >
          <span className={c.mark} aria-hidden="true"><kit.KindTile system={v.system} /></span>
          <span className="ct-sr" data-said="">{w.said}</span>
          <span aria-hidden="true">
            <span className={c.name}>{w.to}</span>
            <span className={c.how}>
              <span className={c.trainMark}><kit.TrainMark state={live.words.netMarkState(v, live.now)} system={v.system as never} color={colorOf(line)} /></span>
              {w.how}
            </span>
          </span>
        </button>
      </li>
    );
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
            <span className={c.mark} aria-hidden="true"><ConnectionMark systems={changes} express={express} size={express ? 24 : 18} /></span>
            <span>
              <span className={c.nameRow}>
                <span className={c.name}>{ms?.name ?? st.name}</span>
                {express ? <><span className="ct-sr">, </span><ServiceBadge service="express" /></> : null}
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
        {/* The count only once the page has heard: before that, no number and no "none". */}
        {heard ? <span className={c.count}><span className="ct-sr">, </span><span className={c.mono}>{trainRows}</span> {countSaid(line.system, trainRows)}</span> : null}
      </h3>
      {!heard ? <div className={c.state}><Skeleton variant="text" lines={1} /></div>
        : !trainRows ? <p className={c.state} data-strip-empty="">{emptySaid(line.system, systemName, silent)}</p>
        : null}
      <ol ref={listEl} className={cx(c.stops, line.system === "ferry" && c.dashed)} style={{ "--line": colorOf(line) } as CSSProperties} data-line-stops={line.id}>
        {rows.map((r) => (r.kind === "stop" ? stopRow(r.station) : r.kind === "fold" ? foldRow(r) : trainRow(r)))}
      </ol>
    </section>
  );
}
