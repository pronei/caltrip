// The Bay mode: the pane of /map/ with nothing snapped (its header, then the picked train, Caltrain's trains now with
// the one key, On the map, the stations; the parts are in ./pane). /map/ ships it in its first script (BayMapBay);
// the other map pages load it after hydration (./modes.ts). What only the Bay pane shows belongs here or in a part
// only this file imports; what the Area's first paint needs too belongs in the core (islands/BayMap.tsx, ./pane).
// Everything here renders on the server too: the lists and links are the map without script, and the trains list is
// how a keyboard or screen reader picks a train.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { MarkKey, Provenance, SystemRow, TrainMark, type MarkKeyItem } from "@caltrip/ui";
import type { ReactNode } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import type { MapStation, MapVehicle } from "../map/model";
import { positionsNote, type PositionSource } from "../lib/positions";
import type { BayMode } from "./modes";
import type { Picked } from "./selection";
import { untilTimetable } from "./sheets";
import type { SystemsOn } from "./systems";
import { NO_LIVE_DATA, systemNote as liveNote } from "./words";
import { BAY_TITLE } from "./pane/Glance";
import { PickedCard, type NextStop } from "./pane/Picked";
import { Stations } from "./pane/Stations";
import { TrainsNow } from "./pane/TrainsNow";
import s from "./BayMap.module.css";
import pane from "./pane/pane.module.css";

/** Where the trains' positions came from, for the Provenance line under the trains. */
export type PositionsNote = { source: "schedule" | "live" | "illustrative"; detail: string };

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "short", day: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });

/** "Trains on the Bay now" over "Tuesday, Dec 1 · 5:57 PM", on the line's clock. */
export function bayHeader(clock: number | null) {
  return {
    title: BAY_TITLE,
    meta: clock === null ? untilTimetable("Train positions") : <>{DAY.format(clock)} · <span className={s.mono}>{CLOCK.format(clock)}</span></>,
  };
}

/** What a row says about a system's trains: the network view's row when there is one; Caltrain's from its list otherwise. */
function systemNote(id: SystemId, empty: boolean, caltrain: { count: number; note: string; fromTimetable?: number }, status?: NetworkSystemStatus, replay?: boolean): string {
  if (empty) return "Not in this week's data";
  if (status && id === "caltrain") {
    // The list and the map also keep the trains only the timetable places: count them, and say so.
    const fromTimetable = caltrain.fromTimetable ?? 0;
    const placed = caltrain.count - fromTimetable;
    if (placed > 0) return [liveNote({ ...status, vehicles: caltrain.count }, replay), fromTimetable ? `${fromTimetable} from the timetable` : ""].filter(Boolean).join(" · ");
  } else if (status) return liveNote(status, replay);
  if (id === "caltrain") return `${caltrain.count} ${caltrain.count === 1 ? "train" : "trains"} · ${caltrain.note}`;
  return NO_LIVE_DATA;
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
  empty: SystemId[];
  soloLines?: { name: string; color: string }[];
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
  /** The network view's rows, one per system; absent with the vehicles stream or no live service. */
  status?: NetworkSystemStatus[];
  /** Caltrain's positions interval, from the network view. */
  everySeconds?: number;
  reduced?: boolean;
  stationName?: (id: string) => string | undefined;
  /** The traffic switch (M6), under the systems. */
  traffic?: ReactNode;
};

export function BaySheet(p: BaySheetProps) {
  const note = p.note ?? positionsNote(p.trains as PositionSource[], p.source, p.everySeconds);
  const row = (id: SystemId) => p.status?.find((x) => x.system === id);
  const feedOf = (id: SystemId) => row(id)?.feed ?? "511";
  return (
    <>
      <PickedCard picked={p.picked} corridor={p.corridor} now={p.now} onClose={() => p.onPick(null)} next={p.next} reduced={p.reduced} stationName={p.stationName} feedOf={feedOf} />
      <section className={pane.sec} aria-labelledby="bay-trains" data-trains="">
        <h3 id="bay-trains" className={cx(pane.label, "ct-text-label")}>Caltrain trains now</h3>
        <TrainsNow corridor={p.corridor} trains={p.trains} picked={p.picked} onPick={p.onPick} now={p.now} on={p.systems.caltrain} />
        {p.systems.caltrain ? <Provenance className={pane.after} source={note.source} detail={note.detail} /> : null}
        <MarkKey className={cx(pane.after, pane.key)} title="Train key, every system" items={FRESHNESS} />
      </section>
      {/* Switches need script; without it the preview shows the systems that are on at first. */}
      <section className={cx(pane.sec, "ct-js-only")} aria-labelledby="bay-systems">
        <h3 id="bay-systems" className={cx(pane.label, "ct-text-label")}>On the map</h3>
        <div className={s.systems}>
          {SYSTEMS.map((id) => {
            const empty = p.empty.includes(id);
            return (
              <SystemRow
                key={id}
                system={id}
                name={SYSTEM_NAME[id]}
                on={p.systems[id] && !empty}
                onChange={(on) => p.onSystem(id, on)}
                note={systemNote(id, empty, { count: p.trains.length, note: shortNote(note), fromTimetable: p.trains.filter((t) => t.provenance === "schedule").length }, p.status ? (row(id) ?? { system: id, feed: "511", positions: "none", asOf: null, stale: true, vehicles: 0 }) : undefined, p.source === "replay")}
                disabled={empty}
                lines={p.soloLines && p.systems[id] ? p.soloLines : undefined}
              />
            );
          })}
        </div>
        {p.traffic}
      </section>
      <Stations stations={p.stations} interchanges={p.interchanges} />
    </>
  );
}

/** The Bay mode, as the island takes it (./modes.ts). */
export const bay: BayMode = { BaySheet, bayHeader };
