// On the map: every layer in one place. Rail and ferries, the six systems as the kit's SystemCards (point at a head
// to peek its key, click to pin it, the switch beside it to show or hide the system; one switched on out of view
// offers "Show it"), then Roads, the traffic switch.
// The switches need script, so without it the cards and Roads are hidden and each system's key is listed instead,
// from the same data, ending with what needs script rather than with anything about live data. Under the cards, a status line says when one system or none is on, and "Show the usual systems"
// is there whenever the set isn't the usual four. Bay-mode code: only ../bay.tsx imports it.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_DEFAULT_ON, SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { SystemCard, useSystemCards, type SystemLegend } from "@caltrip/ui";
import { useEffect, useState, type ReactNode } from "react";
import { cx, formatClock } from "../../map/format";
import type { MapStation } from "../../map/model";
import type { Heard } from "../../lib/heard";
import type { SystemLine } from "../server";
import { TIMETABLE, TIMETABLE_FAILED, type TimetableWait } from "../sheets";
import type { SystemsOn } from "../systems";
import { cardNote, setStatus } from "../cardWords";
import { HHMM, systemNote } from "../words";
import { legendFor } from "./systemKeys";
import { ShowUsual } from "./Usual";
import p from "./OnTheMap.module.css";
import pane from "./pane.module.css";

export type OnTheMapProps = {
  systems: SystemsOn;
  onSystem(id: SystemId, on: boolean): void;
  /** "Show the usual systems": the defaults back. */
  onUsual(): void;
  /**
   * Systems switched on with none of their lines in view, on a map the rider has moved: each one's card says "Off
   * screen" with a "Show it" button, which frames that system (`onShow`).
   */
  offScreen?: SystemId[];
  onShow?(id: SystemId): void;
  empty: SystemId[];
  status?: NetworkSystemStatus[];
  replay?: boolean;
  /** Every system's lines by id, name and colour, in key order. */
  lines: Partial<Record<SystemId, SystemLine[]>>;
  /**
   * The lines switched off one by one (../systems.ts, WP32): each card's chips show them unpressed, and its note counts
   * the lines drawn and their trains. `onLine` is a chip pressed; without it the cards have no chips.
   */
  off?: ReadonlySet<string>;
  onLine?(id: string, on: boolean): void;
  /** The view's vehicles, each with its line: a card with some lines off counts the drawn lines' trains. */
  vehicles?: readonly { system: SystemId; line: string }[] | null;
  interchanges: Record<string, SystemId[]>;
  stations: MapStation[];
  /**
   * Caltrain's trains as the list has them (the timetable's included); where their places come from in a few words
   * ("positions from 511") for its card, and as the trains' positions note says it, for its key's last line, for when
   * the service sends no row. `wait`: there are none because the timetable is on its way, or couldn't load.
   */
  caltrain: { count: number; fromTimetable: number; note: string; detail: string; wait?: TimetableWait };
  traffic?: ReactNode;
  /** The heading's id, so the Systems button can move focus to it. */
  headingId: string;
  /** The page's clock: a quiet card's next departure is said only while it is still ahead of it. */
  now: number;
  /** What the page has heard on the network stream: until it has answered, no card says a system has no live data. */
  heard?: Heard;
};

const trains = (n: number) => `${n} ${n === 1 ? "train" : "trains"}`;
const NO_LINES: ReadonlySet<string> = new Set();

/** Without script, in untilTimetable's words: what needs it and (`timetable`, for Caltrain's) where its times are. Only On the map says it, so it ships with the Bay. */
function needsScript(what: string, timetable = false): ReactNode {
  return timetable ? <>{what} need script. {TIMETABLE}</> : `${what} need script.`;
}

/** "6:25 AM": a time from the service, on the line's clock, as the page prints clock times; "" if it doesn't parse. */
const clockOf = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? formatClock(HHMM.format(t)) : "";
};

/**
 * Caltrain's card counts the list's trains, the ones only the timetable places too, and says how many those are.
 * With none while the timetable is on its way, it says that instead of a count.
 */
function caltrainNote(c: OnTheMapProps["caltrain"], o: { on: boolean; missing: boolean; status?: NetworkSystemStatus; replay?: boolean }): string {
  if (o.missing || !o.on) return cardNote("caltrain", o);
  if (c.wait) return c.wait === "failed" ? TIMETABLE_FAILED : "Loading the timetable…";
  if (o.status && c.count - c.fromTimetable > 0) {
    return [systemNote({ ...o.status, vehicles: c.count }, o.replay), c.fromTimetable ? `${c.fromTimetable} from the timetable` : ""].filter(Boolean).join(" · ");
  }
  return `${trains(c.count)} · ${c.note}`;
}

/**
 * A system's key in plain markup, for readers without script: its name, then each part of its key as a list. Its last
 * line is `how` (the service's figure, once a row has come; otherwise what needs script).
 */
function PlainKey({ id, legend, how }: { id: SystemId; legend: SystemLegend; how: ReactNode }) {
  const name = SYSTEM_NAME[id];
  const list = (head: string, items: { mark: ReactNode; label: string }[]) => (
    <>
      <h6 className={cx(p.plainHead, "ct-text-label")}>{head}</h6>
      <ul className={p.plainList} aria-label={`${name} ${head.toLowerCase()}`}>
        {items.map((it) => <li key={it.label}><span className={p.plainMark} aria-hidden="true">{it.mark}</span>{it.label}</li>)}
      </ul>
    </>
  );
  return (
    <div className={p.plainKey}>
      <h5 className={p.plainName}>{name}</h5>
      {legend.services ? <><h6 className={cx(p.plainHead, "ct-text-label")}>Service</h6><p className={p.plainList}>{legend.services}</p></> : null}
      {legend.lines?.length ? list(legend.linesHead ?? "Lines", legend.lines.map((l) => ({ mark: <span className={p.plainSwatch} style={{ background: l.color }} />, label: l.name }))) : null}
      {list(legend.marksHead, legend.marks)}
      {legend.noLive ? <p className={p.plainNote}>{legend.noLive}</p> : null}
      {legend.stops?.length ? list(legend.stopsHead ?? "Stations", legend.stops) : null}
      <p className={p.plainNote}>{how}</p>
    </div>
  );
}

export function OnTheMap(props: OnTheMapProps) {
  const cards = useSystemCards<SystemId>();
  const row = (id: SystemId) => props.status?.find((x) => x.system === id);
  const off = props.off ?? NO_LINES;
  // The one system on, as ../systems.ts solo() says it; inline, since importing that module here splits it into a
  // chunk of its own in every map page's first script.
  const onIds = SYSTEMS.filter((id) => props.systems[id]);
  const soloId = onIds.length === 1 ? onIds[0] : null;
  // Not the usual four with every line (../systems.ts isUsual, inline for the same reason): the way back shows.
  const usual = SYSTEMS.every((id) => props.systems[id] === SYSTEM_DEFAULT_ON[id]) && !off.size;
  // The line chips (./LineChips.tsx) arrive after hydration, a chunk of their own, so the Bay's first script carries
  // none and a card pinned open has them at once. A card pinned before they come lists its lines in its key meanwhile.
  const [chipsPart, setChipsPart] = useState<typeof import("./LineChips") | null>(null);
  const wantChips = Boolean(props.onLine);
  useEffect(() => {
    if (wantChips && !chipsPart) import("./LineChips").then(setChipsPart, () => {});
  }, [wantChips, chipsPart]);
  /** A line of `system` is drawn: its system on (and in this week's data), the line not switched off. */
  const drawnOf = (system: SystemId) => (line: string) => props.systems[system] && !props.empty.includes(system) && !off.has(line);
  // The Caltrain stations each system meets, in line order, San Francisco to Gilroy.
  const meets = (id: SystemId) => props.stations.filter((st) => props.interchanges[st.id]?.includes(id)).map((st) => st.name);
  const each = SYSTEMS.map((id) => {
    const missing = props.empty.includes(id);
    const on = props.systems[id] && !missing;
    const status = row(id);
    const legend = legendFor(id, { lines: props.lines[id], solo: soloId === id, status, replay: props.replay, interchangeNames: meets(id), on, positions: props.caltrain.detail, heard: props.heard });
    // Its lines drawn of all it has, and (with some off) the view's trains on those.
    const mine = props.lines[id] ?? [];
    const drawn = drawnOf(id);
    const shown = mine.filter((l) => drawn(l.id));
    const some = shown.length < mine.length && on;
    const ids = some ? new Set(shown.map((l) => l.id)) : null;
    const trains = ids && props.vehicles ? props.vehicles.filter((v) => v.system === id && ids.has(v.line)).length : undefined;
    const lines = id === "caltrain" ? undefined : { of: mine.length, on: on ? shown.length : 0, trains };
    const o = { on, missing, status, replay: props.replay, format: clockOf, now: props.now, heard: props.heard, lines };
    // Without script there is never a row: the plain key says live positions need it (Caltrain's, where its times are).
    const plainHow = status ? legend.how : needsScript("Live positions", id === "caltrain");
    // Chips for a system with more than one line, once they have arrived (a card pinned open shows them).
    const LineChips = chipsPart?.LineChips;
    const chips = LineChips && props.onLine && mine.length > 1 && !missing ? <LineChips system={id} lines={mine} drawn={drawn} onLine={props.onLine} /> : undefined;
    return { id, on, missing, legend, plainHow, chips, note: id === "caltrain" ? caltrainNote(props.caltrain, o) : cardNote(id, o) };
  });
  return (
    <section className={pane.sec} aria-labelledby={props.headingId}>
      <h3 id={props.headingId} className={cx(pane.label, p.target, "ct-text-label")} tabIndex={-1}>On the map</h3>
      <div className={p.group} role="group" aria-labelledby={`${props.headingId}-rail`}>
        <h4 id={`${props.headingId}-rail`} className={p.groupH}>Rail and ferries <span className="ct-js-only">· point at one, or open it, for its key</span></h4>
        {/* The switches need script; without it, each key is listed below instead. */}
        <div className={cx(p.cards, "ct-js-only")}>
          {each.map(({ id, on, missing, legend, note, chips }) => (
            <SystemCard
              key={id}
              system={id}
              name={SYSTEM_NAME[id]}
              note={note}
              on={on}
              missing={missing}
              onSwitch={(v) => props.onSystem(id, v)}
              state={cards.stateOf(id)}
              onHead={(over) => cards.head(id, over)}
              onToggle={() => cards.toggle(id)}
              legend={legend}
              chips={chips}
              action={on && props.offScreen?.includes(id) ? { note: "Off screen", label: "Show it", onAction: () => props.onShow?.(id) } : undefined}
            />
          ))}
        </div>
        <div className="ct-nojs-only">
          {each.map(({ id, legend, plainHow }) => <PlainKey key={id} id={id} legend={legend} how={plainHow} />)}
        </div>
        {/* One polite region, there from the first render, so a change to it is announced: which system is alone, or none. */}
        <p className={p.status} role="status">{setStatus(props.systems)}</p>
        {usual ? null : <ShowUsual onClick={props.onUsual} />}
      </div>
      {/* Traffic is a switch too: without script there is nothing to show here. */}
      <div className={cx(p.group, "ct-js-only")} role="group" aria-labelledby={`${props.headingId}-roads`}>
        <h4 id={`${props.headingId}-roads`} className={p.groupH}>Roads</h4>
        {props.traffic}
      </div>
    </section>
  );
}
