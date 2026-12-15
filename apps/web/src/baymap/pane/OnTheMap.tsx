// On the map: every layer in one place. Rail and ferries, the six systems as the kit's SystemCards (press a head to
// open its lines' chips, again to close them, the switch beside it to show or hide the system; one switched on out of
// view offers "Show it"); under the cards a status line says when one system or none is on, and "Show the usual
// systems" is there whenever the set isn't the usual four. Then the Key, one group for every system switched on (the
// owner's review of 2026-12-15 took each system's key out of its card), and Roads, the traffic switch.
// The switches need script, so without it the cards and Roads are hidden and the Key lists the usual four systems'
// marks, from the same data, each ending with what needs script rather than with anything about live data.
// Bay-mode code: only ../bay.tsx imports it.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_DEFAULT_ON, SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { SystemCard, useSystemCards } from "@caltrip/ui";
import type { ReactNode } from "react";
import { cx, formatClock } from "../../map/format";
import type { MapStation } from "../../map/model";
import type { Heard } from "../../lib/heard";
import type { SystemLine } from "../server";
import type { LineCardOf } from "./LineChips";
import { TIMETABLE, TIMETABLE_FAILED, type TimetableWait } from "../sheets";
import type { SystemsOn } from "../systems";
import { cardNote, setStatus } from "../cardWords";
import { HHMM, systemNote } from "../words";
import { legendFor, type SystemLegend } from "./systemKeys";
import { ShowUsual } from "./Usual";
import p from "./OnTheMap.module.css";
import pane from "./pane.module.css";

/**
 * The line switches, from the island through the Bay pane (WP32). `off`: the lines switched off one by one
 * (../lineSwitch.ts), for the way back. `card`: each card's chips and, with some lines off, the count of those drawn
 * and their trains (./LineChips.tsx › lineCards), once the island has loaded them after hydration with the rule
 * (../lineParts.ts). Until then no line is off, and no card opens.
 */
export type LineSwitches = { off: ReadonlySet<string>; card?: LineCardOf };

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
  /** The line switches (WP32); without them every line is drawn and the cards have no chips. */
  lineSwitch?: LineSwitches;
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
 * One system's part of the Key: its name, then each part of its key as a list. `shown` says where it shows: a system
 * switched on shows with script, one of the usual four without it (there the switches don't work, and the usual four
 * are what the map draws). Its lines are listed only without script, where the cards have no chips. Its last line is
 * how often the service asks it: with script `legend.how`, without it `plainHow` (the service's figure, once a row
 * has come; otherwise what needs script).
 */
function SystemKey({ id, legend, plainHow, shown }: { id: SystemId; legend: SystemLegend; plainHow: ReactNode; shown: { js: boolean; nojs: boolean } }) {
  const name = SYSTEM_NAME[id];
  const list = (head: string, items: { mark: ReactNode; label: string }[], className?: string) => (
    <div className={className}>
      <h6 className={cx(p.plainHead, "ct-text-label")}>{head}</h6>
      <ul className={p.plainList} aria-label={`${name} ${head.toLowerCase()}`}>
        {items.map((it) => <li key={it.label}><span className={p.plainMark} aria-hidden="true">{it.mark}</span>{it.label}</li>)}
      </ul>
    </div>
  );
  const how = (what: ReactNode, where: string) => <p className={cx(p.plainNote, where)}>{what}</p>;
  return (
    <div className={cx(p.plainKey, shown.js ? (shown.nojs ? undefined : "ct-js-only") : "ct-nojs-only")} data-key-system={id}>
      <h5 className={p.plainName}>{name}</h5>
      {legend.services ? <><h6 className={cx(p.plainHead, "ct-text-label")}>Service</h6><p className={p.plainList}>{legend.services}</p></> : null}
      {legend.lines?.length ? list(legend.linesHead ?? "Lines", legend.lines.map((l) => ({ mark: <span className={p.plainSwatch} style={{ background: l.color }} />, label: l.name })), "ct-nojs-only") : null}
      {legend.linesNote ? <p className={cx(p.plainNote, "ct-js-only")}>{legend.linesNote}</p> : null}
      {list(legend.marksHead, legend.marks)}
      {legend.noLive ? <p className={p.plainNote}>{legend.noLive}</p> : null}
      {legend.stops?.length ? list(legend.stopsHead ?? "Stations", legend.stops) : null}
      {shown.js ? how(legend.how, "ct-js-only") : null}
      {shown.nojs ? how(plainHow, "ct-nojs-only") : null}
    </div>
  );
}

export function OnTheMap(props: OnTheMapProps) {
  const cards = useSystemCards<SystemId>();
  const row = (id: SystemId) => props.status?.find((x) => x.system === id);
  const ls = props.lineSwitch;
  // The one system on, as ../systems.ts solo() says it; inline, since importing that module here splits it into a
  // chunk of its own in every map page's first script.
  const onIds = SYSTEMS.filter((id) => props.systems[id]);
  const soloId = onIds.length === 1 ? onIds[0] : null;
  // Not the usual four with every line (../systems.ts isUsual, inline for the same reason): the way back shows.
  const usual = SYSTEMS.every((id) => props.systems[id] === SYSTEM_DEFAULT_ON[id]) && !ls?.off.size;
  // The Caltrain stations each system meets, in line order, San Francisco to Gilroy.
  const meets = (id: SystemId) => props.stations.filter((st) => props.interchanges[st.id]?.includes(id)).map((st) => st.name);
  const each = SYSTEMS.map((id) => {
    const missing = props.empty.includes(id);
    const on = props.systems[id] && !missing;
    const status = row(id);
    const legend = legendFor(id, { lines: props.lines[id], solo: soloId === id, status, replay: props.replay, interchangeNames: meets(id), on, positions: props.caltrain.detail, heard: props.heard });
    // All its lines, counted (Caltrain's one never is: cardNote counts two or more); once the switches' chunk has come,
    // its chips and, with some lines off, how many are drawn and the trains on those (./LineChips.tsx › lineCards).
    // A system not in this week's data is one with no lines (server.ts › pageNetwork), so it gets neither.
    const mine = props.lines[id] ?? [];
    const c = ls?.card?.(id, SYSTEM_NAME[id], mine, on, status);
    const o = { on, missing, status: c?.status ?? status, replay: props.replay, format: clockOf, now: props.now, heard: props.heard, lines: { of: mine.length, some: c?.some } };
    // Without script there is never a row: the plain key says live positions need it (Caltrain's, where its times are).
    const plainHow = status ? legend.how : needsScript("Live positions", id === "caltrain");
    return { id, on, missing, legend, plainHow, chips: c?.chips, note: id === "caltrain" ? caltrainNote(props.caltrain, o) : cardNote(id, o) };
  });
  return (
    <section className={pane.sec} aria-labelledby={props.headingId}>
      <h3 id={props.headingId} className={cx(pane.label, p.target, "ct-text-label")} tabIndex={-1}>On the map</h3>
      {/* The switches need script; without it the Key below lists the usual systems' marks. */}
      <div className={cx(p.group, "ct-js-only")} role="group" aria-labelledby={`${props.headingId}-rail`}>
        <h4 id={`${props.headingId}-rail`} className={p.groupH}>Rail and ferries <span>· open one for its lines</span></h4>
        <div className={p.cards}>
          {each.map(({ id, on, missing, note, chips }) => (
            <SystemCard
              key={id}
              system={id}
              name={SYSTEM_NAME[id]}
              note={note}
              on={on}
              missing={missing}
              onSwitch={(v) => props.onSystem(id, v)}
              state={cards.stateOf(id)}
              onToggle={() => cards.toggle(id)}
              chips={chips}
              action={on && props.offScreen?.includes(id) ? { note: "Off screen", label: "Show it", onAction: () => props.onShow?.(id) } : undefined}
            />
          ))}
        </div>
        {/* One polite region, there from the first render, so a change to it is announced: which system is alone, or none. */}
        <p className={p.status} role="status">{setStatus(props.systems)}</p>
        {usual ? null : <ShowUsual onClick={props.onUsual} />}
      </div>
      {/* The Key: one card for every system, under the cards, grouped by system in the cards' order. With script, the
          systems switched on; without it, the usual four. */}
      <div className={cx(p.group, p.key)} role="group" aria-labelledby={`${props.headingId}-key`} data-key="">
        <h4 id={`${props.headingId}-key`} className={p.groupH}>Key</h4>
        {each.map(({ id, on, legend, plainHow }) => (on || SYSTEM_DEFAULT_ON[id] ? <SystemKey key={id} id={id} legend={legend} plainHow={plainHow} shown={{ js: on, nojs: SYSTEM_DEFAULT_ON[id] }} /> : null))}
        {each.some((e) => e.on) ? null : <p className={cx(p.plainNote, "ct-js-only")} data-key-none="">No system is on the map, so there are no marks to explain. Switch one on above to see its key here.</p>}
      </div>
      {/* Traffic is a switch too: without script there is nothing to show here. */}
      <div className={cx(p.group, "ct-js-only")} role="group" aria-labelledby={`${props.headingId}-roads`}>
        <h4 id={`${props.headingId}-roads`} className={p.groupH}>Roads</h4>
        {props.traffic}
      </div>
    </section>
  );
}
