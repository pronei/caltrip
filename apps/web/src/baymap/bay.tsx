// The Bay mode: the pane of /map/ with nothing snapped (its header, then the picked train, On the map, Caltrain's
// trains now with the one key and the link to Lines, the stations: board 27's order; the parts are in ./pane). /map/ ships it in its first script (BayMapBay);
// the other map pages load it after hydration (./modes.ts). What only the Bay pane shows belongs here or in a part
// only this file imports; what the Area's first paint needs too belongs in the core (islands/BayMap.tsx, ./pane).
// Everything here renders on the server too: the lists and links are the map without script, and the trains list is
// how a keyboard or screen reader picks a train.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { MarkKey, Provenance, TrainMark, type MarkKeyItem } from "@caltrip/ui";
import type { ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import type { LngLat, MapStation, MapVehicle } from "../map/model";
import type { Heard } from "../lib/heard";
import { positionsNote, type PositionSource } from "../lib/positions";
import { SYSTEMS_HEADING, type BayMode } from "./modes";
import type { Picked } from "./selection";
import { untilTimetable, type TimetableWait } from "./sheets";
import type { PageNetwork, SystemLine } from "./server";
import { solo, type SystemsOn } from "./systems";
import { BAY_TITLE } from "./pane/labels";
import { panePart } from "./pane/part";
import { OnTheMap, type LineSwitches } from "./pane/OnTheMap";
import { CloseMark, PickedCard, type NextStop } from "./pane/Picked";
import { Stations } from "./pane/Stations";
import { SystemStations } from "./pane/SystemStations";
import { TrainList, TrainsNow } from "./pane/TrainsNow";
import { changeFor } from "./labels";
import s from "./BayMap.module.css";
import pane from "./pane/pane.module.css";

/** Where the trains' positions came from, for the Provenance line under the trains. */
export type PositionsNote = { source: "schedule" | "live" | "illustrative"; detail: string };

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "short", day: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });

/** "Trains on the Bay now" over "Tuesday, Dec 1 · 5:57 PM", on the line's clock; `failed`: the timetable couldn't load. */
export function bayHeader(clock: number | null, failed = false) {
  return {
    title: BAY_TITLE,
    meta: clock === null ? untilTimetable("Train positions", failed) : <>{DAY.format(clock)} · <span className={s.mono}>{CLOCK.format(clock)}</span></>,
  };
}

/** The one key, about freshness, for every system: the halo is a report's age, in time. */
const FRESHNESS: MarkKeyItem[] = [
  { mark: <TrainMark state="reported" />, label: "Just reported", detail: "in the last 90 seconds" },
  { mark: <TrainMark state="ageing" />, label: "Report getting old", detail: "the halo widens with its age, to 3 minutes" },
  { mark: <TrainMark state="estimated" />, label: "Estimated from stop times" },
  { mark: <TrainMark state="timetable" />, label: "From the timetable", detail: "no report yet" },
];

const shortNote = (n: PositionsNote) => (n.source === "live" ? "positions from 511" : n.source === "illustrative" ? "illustrative positions" : "estimated from the timetable");

export type BaySheetProps = {
  systems: SystemsOn;
  onSystem(id: SystemId, on: boolean): void;
  /** "Show the usual systems", under On the map's cards. */
  onUsual(): void;
  /** Systems switched on with nothing of them in view: their cards offer "Show it", which frames them (`onShow`). */
  offScreen?: SystemId[];
  onShow?(id: SystemId): void;
  empty: SystemId[];
  /** Every system's lines by id, name and colour, for its key and its chips. */
  lines: Partial<Record<SystemId, SystemLine[]>>;
  /** The line switches (WP32), for On the map's cards. */
  lineSwitch?: LineSwitches;
  trains: MapVehicle[];
  picked: Picked;
  onPick(id: string | null): void;
  stations: MapStation[];
  interchanges: Record<string, SystemId[]>;
  corridor: Corridor;
  now: number;
  source?: string | null;
  /** Overrides the note worked out from the trains (the scenario's words). */
  note?: PositionsNote;
  next?: NextStop | null;
  /** How the picked Caltrain train has run lately (#205): the block the picked card carries. */
  timeliness?: ReactNode;
  /** The network view's rows, one per system; absent with the vehicles stream or no live service. */
  status?: NetworkSystemStatus[];
  /** Caltrain's positions interval, from the network view's own field: read only when Caltrain's row carries none. */
  everySeconds?: number;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  lineOf?: (id: string) => { name: string; color: string } | undefined;
  /** The traffic switch (M6), under Roads. */
  traffic?: ReactNode;
  /** The timetable isn't here yet, or couldn't load: a list with nothing in it says that, not that nothing is there. */
  timetable?: TimetableWait;
  /**
   * What the page has heard on the network stream: until it has answered, the cards say live data is on its way or
   * hasn't reached the page, never that there is none.
   */
  heard?: Heard;
  /** What the page has heard on the stream Caltrain's positions come from: the positions note says no more than that. */
  positionsHeard?: Heard;
  /** /map/network.json, once the map has it: with one system on (not Caltrain), its stations are listed by line. */
  network?: PageNetwork | null;
  /** A station chosen in that list: bring it to the middle of the map. Absent when the map failed: the list is then only words. */
  onStop?(at: LngLat): void;
  /**
   * On Lines (WP31), the Lines pane's parts, drawn with what this mode names for it (the pane imports it: ./lines/lines.tsx › kitOf): the pick's card
   * at the top, in place of this one (a picked station's, or the picked train's, named from the diagram's model
   * too: one pick at a time), and under it two tabs (the owner's review, 2026-12-15): "Line", the strip, one line
   * stop by stop, with the train key under it, in place of Caltrain trains now and the stations; and "On the map",
   * this pane's own On the map (`onTheMap`, handed over to be drawn there). The Bay pane is otherwise as it is.
   */
  linesPane?: (part: "card" | "strip", onTheMap?: ReactNode) => ReactNode;
};

export function BaySheet(p: BaySheetProps) {
  const row = (id: SystemId) => p.status?.find((x) => x.system === id);
  // Caltrain's interval in one place (#219): its row's, which its card's key reads too; the view's own field for a
  // service whose rows don't carry one.
  const every = row("caltrain")?.everySeconds ?? p.everySeconds;
  const note = p.note ?? positionsNote(p.trains as PositionSource[], p.source, every, p.positionsHeard);
  // No trains until the timetable comes: the list says it is on its way, and no line says where nothing came from.
  const wait = p.trains.length ? undefined : p.timetable;
  const feedOf = (id: SystemId) => row(id)?.feed ?? "511";
  const only = solo(p.systems);
  const onTheMap = (
    <OnTheMap
      systems={p.systems}
      onSystem={p.onSystem}
      onUsual={p.onUsual}
      offScreen={p.offScreen}
      onShow={p.onShow}
      empty={p.empty}
      status={p.status}
      replay={p.source === "replay"}
      lines={p.lines}
      lineSwitch={p.lineSwitch}
      interchanges={p.interchanges}
      stations={p.stations}
      caltrain={{ count: p.trains.length, fromTimetable: p.trains.filter((t) => t.provenance === "schedule").length, note: shortNote(note), detail: note.detail, wait }}
      traffic={p.traffic}
      headingId={SYSTEMS_HEADING.bay}
      now={p.now}
      heard={p.heard}
    />
  );
  return (
    <>
      {p.linesPane?.("card") ?? <PickedCard picked={p.picked} corridor={p.corridor} now={p.now} onClose={() => p.onPick(null)} next={p.next} timeliness={p.timeliness} reduced={p.reduced} stationName={p.stationName} feedOf={feedOf} lineOf={p.lineOf} />}
      {/* On the map first, under a pick's card (the owner's ask of 12-10, board 27's order); then Caltrain's trains. On
          Lines, the pane's two tabs hold On the map and the strip (the owner's review, 2026-12-15). */}
      {p.linesPane?.("strip", onTheMap) ?? <>
      {onTheMap}
      <section className={pane.sec} aria-labelledby="bay-trains" data-trains="">
        {/* Where focus goes when a pick with no row here is let go (islands/BayMap.tsx › onPick). */}
        <h3 id="bay-trains" className={cx(pane.label, s.focusTarget, "ct-text-label")} tabIndex={-1} data-after-pick="">Caltrain trains now</h3>
        <TrainsNow corridor={p.corridor} trains={p.trains} picked={p.picked} onPick={p.onPick} now={p.now} on={p.systems.caltrain} wait={wait} />
        {p.systems.caltrain && !wait ? <Provenance className={pane.after} source={note.source} detail={note.detail} /> : null}
        <Key />
        {/* Where the rest is (board 27): the Lines view, every system's lines and stops as one diagram. */}
        <p className={pane.after}><a className={s.actionLink} href="/map/lines/" data-lines-link="">Every line, stop by stop</a></p>
      </section>
      {only && only !== "caltrain" && p.network ? <SystemStations system={only} network={p.network} onStop={p.onStop} /> : null}
      <Stations stations={p.stations} interchanges={p.interchanges} />
      </>}
    </>
  );
}

/** The train key, every system: under Caltrain's trains on the Bay, under the strip on Lines. */
export const Key = () => <MarkKey className={cx(pane.after, pane.key)} title="Train key, every system" items={FRESHNESS} />;

/**
 * What the Lines pane's strip and cards draw with (WP31), with the pane parts (`bay.pane`: the picked card's kind
 * tile and mark) and the key: Caltrain's rows as "Caltrain trains now" has them, the stations list's words for a
 * change, the picked train's card and its close mark. All already in this mode's chunk, so naming them adds next to nothing to it;
 * the Lines pane takes them by import() of this mode (../lines/lines.tsx › LinesKit), never by a static import,
 * which would split them into chunks of their own.
 */
export { changeFor, CloseMark, PickedCard, TrainList };

/** The Bay mode, as the island takes it (./modes.ts). */
export const bay: BayMode = { BaySheet, bayHeader, pane: panePart };
