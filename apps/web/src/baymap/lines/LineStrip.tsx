// The strip (WP31, board 26; the canvas's "StopStrip", built here; the file is LineStrip because ./strip.ts holds its
// rows and a disk that ignores case can't keep Strip.tsx beside it): in the Lines pane, one line stop by stop, the
// keyboard's and the screen reader's way to every mark on the diagram. A real <select> labelled "Line" chooses the
// line (every line, grouped by system; a switched-off system's group disabled and saying so). Its stops follow in the
// line's order down a stroke of its colour: a Caltrain stop is the link to its Area it is in the stations list, with
// its Express badge and note; another system's stop is a button that picks the station, followed by Chips for the
// other lines of its system that stop there ("Show this stop on the Green line"). Three or more quiet street stops
// fold into one row, a plain disclosure. It rides in the Lines view's lazy part (./live.tsx): no first script holds it.
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { Chip, ConnectionMark, ServiceBadge, Skeleton } from "@caltrip/ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import type { MapVehicle } from "../../map/model";
import { lineLabel, lineSaid } from "../lineLabel";
import type { SystemsOn } from "../systems";
import { intoList, share, type LinesKit, type LinesLive, type Shared } from "./lines";
import type { DiagramLine, DiagramModel } from "./model";
import { drawnName } from "./names";
import { colorOf, stationFacts } from "./StationCard";
import { drawnFor, lineAfterPick, lineInWords, quiet, rowWords, shownLineId, stripRows, type StripRow, type StripTrain } from "./strip";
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

// The card's words for a system with no view yet, restated from ../cardWords.ts (the Lines chunk imports no module of
// the Bay mode's, which would split it out of /map/'s first script; LineStrip.test.tsx holds the copies equal).
export const LIVE_UNHEARD = "Live data hasn’t reached the page yet";
export const LIVE_OLD = "Live data is more than 10 minutes old";

/**
 * A status row with no live data, by the card's rule (../cardWords.ts › cardNote giving "No live data right now"): no
 * vehicles, and the row stale, with no time, or with no positions. A fresh feed with no vehicles is a quiet one: it
 * has live data, and none of its trains are out.
 */
export const silentRow = (s: NetworkSystemStatus): boolean => !s.vehicles && (s.stale || s.asOf === null || s.positions === "none");

/**
 * What the strip can say of a line's trains (board 26's states): `wait` until the stream has answered (the kit's
 * Skeleton, no count and no word that there are none); `live` once its system is in a live view (Caltrain's from the
 * timetable once the page isn't waiting), when its trains are placed and counted; `none` when there is no live data to
 * place them by, in the card's words in the board's no-live-data form, with no count.
 */
export type StripState = { kind: "wait" } | { kind: "live" } | { kind: "none"; said: string };

export function stripState(heard: LinesLive["heard"], system: SystemId, systemName: string, status?: NetworkSystemStatus): StripState {
  if (heard === "waiting") return { kind: "wait" };
  if (system === "caltrain") return { kind: "live" };
  const placed = `so no ${system === "ferry" ? "boats are" : "trains are"} placed. Its stops are below.`;
  // As the card: no row yet is the stream not having answered, or its view set aside; no row once it has, no live data.
  if (!status && heard === "unheard") return { kind: "none", said: `${LIVE_UNHEARD}, ${placed}` };
  if (!status && heard === "old") return { kind: "none", said: `${LIVE_OLD}, ${placed}` };
  if (!status || silentRow(status)) return { kind: "none", said: `No live data from ${systemName} right now, ${placed}` };
  return { kind: "live" };
}

/** A standing train's row, after where it is going (board 26). */
export const STANDING_SAID = "standing here";

/** What the strip says with every line switched off: it lists Caltrain's stops and places no train. */
export const OFF_SAID = "Every line is switched off, so no trains are placed. Caltrain’s stops are below.";

/** What the strip says of a line in a live view with no train on it now. */
export const noTrains = (system: SystemId): string => (system === "ferry" ? "No boats on this route right now" : "No trains on this line right now");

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

/**
 * The line the strip shows: the one chosen while the drawing shows it, else Caltrain if it is drawn, else the first
 * line drawn in the chooser's order (./strip.ts › shownLineId). A line switched off is never listed with its trains.
 */
export function shownLine(m: DiagramModel, chosen: string | null, drawn: ReadonlySet<string>): DiagramLine {
  const id = shownLineId(m, chosen, drawn);
  return m.lines.find((l) => l.id === id) ?? m.lines[0]!;
}

export function Strip({ model, live, kit, shared, systems, off }: StripProps) {
  const drawn = useMemo(() => drawnFor(model, systems, off), [model, systems, off]);
  const line = shownLine(model, shared.line, drawn);
  const isDrawn = drawn.has(line.id);
  const label = lineLabel(line);
  const stations = new Map(model.stations.map((s) => [s.id, s]));
  const stops = line.stops.map((s) => model.stations[s.station]!.id);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** A stop chosen on another line by its chip: shown and focused once the strip has that line. */
  const focusAfter = useRef<string | null>(null);
  const listEl = useRef<HTMLOListElement>(null);
  // The picked station and the other members of its join (one mark): any of their rows is the picked one.
  const pickedStops = new Set(live.stop ? (stationFacts(model, live.stop)?.members.map((x) => x.id) ?? [live.stop]) : []);

  // The line follows a pick: a train's own line; a station's, if the line shown doesn't stop there. Only a drawn line.
  const pickLine = live.pick ? live.vehicles?.find((v) => v.id === live.pick)?.line : undefined;
  useEffect(() => {
    if (!live.pick && !live.stop) return;
    const next = lineAfterPick(model, line.id, { line: pickLine, station: live.stop ?? undefined }, drawn);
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
  const systemName = live.words.systemName[line.system];
  // With every line switched off the strip still lists Caltrain's stops, and places no train: none is drawn.
  const state: StripState = isDrawn
    ? stripState(live.heard, line.system, systemName, live.status?.find((s) => s.system === line.system))
    : { kind: "none", said: OFF_SAID };
  const ours = isCaltrain ? live.caltrain : [];
  const theirs = isCaltrain ? [] : (live.vehicles ?? []).filter((v) => v.line === line.id);
  const byId = new Map<string, MapVehicle | NetworkVehicle>([...ours.map((t) => [String(t.train), t] as const), ...theirs.map((v) => [v.id, v] as const)]);
  const placed = state.kind === "live" ? [...ours.map(caltrainPlace), ...theirs.map(otherPlace)] : [];
  const rows = stripRows(stops, placed, { canFold: (id) => Boolean(stations.get(id) && quiet(stations.get(id)!)), keep: pickedStops });
  const trainRows = rows.filter((r) => r.kind === "train").length;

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
            {/* Where it is, on screen too (board 26: "To Daly City · standing here"); the sentence above says "at …". */}
            <span className={c.name}>{w.to}{w.standing ? ` · ${STANDING_SAID}` : ""}</span>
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
            <span className={c.mark} aria-hidden="true"><ConnectionMark systems={changes} express={express} size={24} /></span>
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
    // Its system's other lines there, as the drawing shows them: a line switched off has no chip.
    const others = st.lines.filter((l) => l !== line.id && drawn.has(l)).map((l) => model.lines.find((x) => x.id === l)).filter((l): l is DiagramLine => Boolean(l && l.system === st.system));
    const picked = pickedStops.has(id);
    const note = st.change.length ? `${kit.changeFor(st.change)}.` : "";
    const short = drawnName(model, st);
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
            {/* A ferry terminal's shortened name on screen, its full name for a screen reader (./names.ts › terminalNames). */}
            {short !== st.name ? <span className={c.name}><span aria-hidden="true">{short}</span><span className="ct-sr">{st.name}</span></span> : <span className={c.name}>{st.name}</span>}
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
                  share({ line: o.id, tab: "line" });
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
      <span className={c.selectWrap}>
        <select id="lines-line" className={c.select} value={line.id} onChange={(e) => share({ line: e.currentTarget.value })}>
          {ORDER.map((sys) => {
            const these = model.lines.filter((l) => l.system === sys);
            if (!these.length) return null;
            const name = live.words.systemName[sys];
            return (
              <optgroup key={sys} label={systems[sys] ? name : `${name} (switched off)`} disabled={!systems[sys]}>
                {/* A line switched off on its own (WP32) is there, disabled and saying so, as its system's group is. */}
                {these.map((l) => {
                  const lineOff = systems[sys] && !drawn.has(l.id);
                  return <option key={l.id} value={l.id} disabled={lineOff}>{lineOff ? `${lineSaid(l)} (switched off)` : lineSaid(l)}</option>;
                })}
              </optgroup>
            );
          })}
        </select>
        <svg className={c.selectChevron} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </span>
      {/* Where focus goes when a pick with no row here is let go (islands/BayMap.tsx › onPick). */}
      <h3 id="lines-strip-head" className={c.head} tabIndex={-1} data-after-pick="">
        <span className={c.headDot} style={{ background: colorOf(line) }} aria-hidden="true" />
        {lineInWords(line.system, label)}
        {/* The count only for trains a live view places (board 26: "Green line · 10 trains"): never while waiting, with
            no live data, or with none on the line. */}
        {state.kind === "live" && trainRows ? <span className={c.count}><span className="ct-sr">, </span><span aria-hidden="true">· </span><span className={c.mono}>{trainRows}</span> {countSaid(line.system, trainRows)}</span> : null}
      </h3>
      {state.kind === "wait" ? <div className={c.state}><Skeleton variant="text" lines={1} /></div>
        : state.kind === "none" ? <p className={c.state} data-strip-empty="" data-strip-silent="">{state.said}</p>
        : !trainRows ? <p className={c.state} data-strip-empty="">{noTrains(line.system)}</p>
        : null}
      <ol ref={listEl} className={cx(c.stops, line.system === "ferry" && c.dashed)} style={{ "--line": colorOf(line) } as CSSProperties} data-line-stops={line.id}>
        {rows.map((r) => (r.kind === "stop" ? stopRow(r.station) : r.kind === "fold" ? foldRow(r) : trainRow(r)))}
      </ol>
    </section>
  );
}
