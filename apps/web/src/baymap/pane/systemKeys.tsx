// Each system's part of the Key under On the map's cards (the owner's review, 2026-12-15: one key for every system,
// outside the cards): its lines by name and colour (listed only without script, where there are no chips), the train
// marks it can ever show, its stop marks and where it meets Caltrain, and how often the service asks it. Bay-mode
// code: only ./OnTheMap.tsx imports it.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { ConnectionMark, TrainChip, TrainMark, type TrainMarkState } from "@caltrip/ui";
import type { ReactNode } from "react";
import type { Heard } from "../../lib/heard";
import { cardNote, GETTING_LIVE, LIVE_OLD, LIVE_UNHEARD, systemHow } from "../cardWords";
import { NO_LIVE_DATA } from "../words";
import p from "./OnTheMap.module.css";

/** One system's key: what the Key lists for it, section by section. */
export type SystemLegend = {
  /** Caltrain's Express, Limited and Local chips. */
  services?: ReactNode;
  lines?: { name: string; color: string }[];
  /** "Lines", or "Routes" for ferries. */
  linesHead?: string;
  linesNote?: string;
  /** "Trains", or "Boats" for ferries. */
  marksHead: string;
  marks: { mark: ReactNode; label: string }[];
  /** "Stations", or "Stops" for Muni Metro. */
  stopsHead?: string;
  stops?: { mark: ReactNode; label: string }[];
  /** Said beneath the marks when the system has no live data: its lines and stations still show, and no trains. */
  noLive?: string;
  /** The last line: how often the system is asked. */
  how: string;
};

/**
 * The marks each system's trains can ever have, as the map draws what the service sends (chips.ts › netMarkState):
 * BART publishes stop times, so its trains are only ever estimated; only Caltrain's and SacRT's are ever placed by the timetable.
 */
const MARKS: Record<SystemId, [TrainMarkState, string][]> = {
  caltrain: [["reported", "Reported"], ["ageing", "Getting old"], ["estimated", "Estimated"], ["timetable", "From the timetable"]],
  bart: [["estimated", "Estimated: BART publishes stop times, not positions"]],
  vta: [["reported", "Reported"], ["ageing", "Getting old"]],
  muni: [["reported", "Reported"], ["ageing", "Getting old"]],
  ferry: [["reported", "Reported"], ["ageing", "Getting old"]],
  rail: [["reported", "Reported"], ["ageing", "Getting old"]],
  sacrt: [["timetable", "From the timetable"]],
};
const STOP: Record<Exclude<SystemId, "caltrain">, string> = { bart: "BART station", vta: "VTA station", muni: "Muni Metro stop", ferry: "Ferry terminal", rail: "Station", sacrt: "SacRT station" };

/** "Millbrae", "Santa Clara and San Jose Diridon", "Mountain View, San Jose Diridon and Tamien". */
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** A stop of another system: a ring in its colour. */
const ring = (id: SystemId) => <span className={p.ring} style={{ ["--sys" as string]: `var(--ct-system-${id})` }} />;

/**
 * One system's key. `interchangeNames` are the Caltrain stations where a rider can change to it, in line order;
 * `on` (default true) says whether it is on the map, for the line about a system with no live data. Without a row
 * from the service (`status`), the last line claims no 511 figure: "Getting live data…" while the stream is still
 * connecting (`heard`); then Caltrain's is `positions`, the sentence its trains' positions note gives (the
 * timetable's, or the scenario's illustrative words), and every other system's is "Live data hasn’t reached the page
 * yet" while the stream hasn't answered, "No live data right now" once it has.
 */
export function legendFor(
  id: SystemId,
  o: { lines?: { name: string; color: string }[]; solo: boolean; status?: NetworkSystemStatus; replay?: boolean; interchangeNames: string[]; on?: boolean; positions?: string; heard?: Heard },
): SystemLegend {
  const name = SYSTEM_NAME[id];
  const marks = MARKS[id].map(([state, label]) => ({ mark: <TrainMark state={state} system={id} />, label }));
  // Caltrain's trains are drawn from the timetable when nothing reports them, so they never go missing.
  const silent = id !== "caltrain" && (o.on ?? true) && cardNote(id, { on: true, missing: false, status: o.status, replay: o.replay, heard: o.heard }) === NO_LIVE_DATA;
  const lines = id === "caltrain" ? undefined : o.lines;
  return {
    services: id === "caltrain" ? (
      <>
        <span className={p.service}><TrainChip number="522" service="express" size="sm" />Express</span>
        <span className={p.service}><TrainChip number="424" service="limited" size="sm" />Limited</span>
        <span className={p.service}><TrainChip number="152" service="local" size="sm" />Local</span>
      </>
    ) : undefined,
    lines,
    linesHead: id === "ferry" ? "Routes" : undefined,
    linesNote: lines?.length ? (o.solo ? `Each in its own colour now: ${name} is the only system on.` : `Each in its own colour while ${name} is the only system on.`) : undefined,
    marksHead: id === "ferry" ? "Boats" : "Trains",
    marks,
    stopsHead: id === "muni" ? "Stops" : undefined,
    stops: id === "caltrain"
      ? [
          { mark: <ConnectionMark size={20} />, label: "Stop" },
          { mark: <ConnectionMark size={20} express />, label: "Express stop" },
          { mark: <ConnectionMark size={20} systems={["bart"]} />, label: "Change here" },
          { mark: <ConnectionMark size={20} systems={["vta", "rail"]} />, label: "Change here, to several" },
        ]
      : [
          { mark: ring(id), label: STOP[id] },
          ...(o.interchangeNames.length ? [{ mark: <ConnectionMark size={20} systems={[id]} />, label: `Change for Caltrain at ${listed(o.interchangeNames)}` }] : []),
        ],
    noLive: silent ? "No live data right now: its lines and stations show, and no trains." : undefined,
    how: systemHow(id, o.status, o.replay, o.heard === "waiting" ? GETTING_LIVE : id === "caltrain" ? o.positions : o.heard === "unheard" ? LIVE_UNHEARD : o.heard === "old" ? LIVE_OLD : NO_LIVE_DATA),
  };
}
