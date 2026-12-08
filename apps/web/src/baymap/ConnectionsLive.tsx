// The Area sheet's Change here: the next departures of each rail or ferry system a Caltrain station connects to, from
// the live service's `connections:<station>` view, drawn by ./pane/ChangeHere (per system its name, one line saying
// where the times came from and how old they are, then up to four rows; with none, why, and the system's timetable).
// Part of the Area mode: ./area.tsx renders it, and the island hands the Area its props, never the component.
import type { ConnectionDeparture, ConnectionSystem, ConnectionsView, LiveStatus } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import type { ReactElement } from "react";
import { swatchColor } from "./network";
import { ChangeHere, CHANGE_ROWS, type ChangeRow, type ChangeSystem } from "./pane/ChangeHere";
import { ageWords, feedOwner, sinceWords } from "./words";

/** A departure this long gone (ms) has left; the next view drops it. */
const GONE_MS = 60_000;
/**
 * A system with no rows says this, the page's words alone (#240): the service sends a row's `note` only for a reason
 * of its own (the budget switched a feed off), and a service from before then sent these words as the note.
 */
export const NO_LIVE_TIMES = "No live times right now";

const HHMM = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The system's source line: live beats estimated beats the timetable, with the times' age; a replay says it is illustrative. */
function sourceLine(rows: ConnectionDeparture[], sys: ConnectionSystem, now: number): string {
  const timetable = !rows.some((d) => d.source !== "timetable");
  const said = rows.some((d) => d.source === "live") ? "Live from 511"
    : rows.some((d) => d.source === "estimated") ? `Estimated from ${feedOwner(sys.feed)} stop times`
    : "From the timetable";
  const old = timetable ? null : ageWords(sys.asOf, now);
  return [said, old, rows.some((d) => d.provenance === "illustrative") ? "replayed (illustrative)" : null].filter(Boolean).join(", ");
}

/** Each system's published timetables, from the connection data: the link a system with no times offers. */
export type Timetables = Partial<Record<SystemId, { label: string; href: string }[]>>;

export type ConnectionsLiveProps = { view: ConnectionsView | null; status: LiveStatus; now: number; expected?: SystemId[]; timetables?: Timetables };

/** The row's note, if it is the service's own reason: a service from before #240 sent the page's words as its note. */
const reasonOf = (sys: ConnectionSystem): string | undefined => (sys.note && sys.note !== NO_LIVE_TIMES ? sys.note : undefined);

/**
 * Why a system with no rows has none, when the view says more than the source line: a stale feed that has reported
 * before has had no usable report since. Not "sent nothing": the service also marks a feed stale when its latest
 * response was rejected. With a reason of the service's own, a feed never heard from, or a fresh feed with nothing to
 * show, the source line says it alone.
 */
function quietWords(sys: ConnectionSystem, now: number): string | undefined {
  const since = !reasonOf(sys) && sys.stale ? sinceWords(sys.asOf, now) : null;
  return since ? `Its last usable report is ${since} old, so no times are shown.` : undefined;
}

export function ConnectionsLive(p: ConnectionsLiveProps): ReactElement | null {
  if (!p.view) {
    const expected = p.expected ?? [];
    if (!expected.length) return null;
    const waiting = p.status === "connecting" || p.status === "live" || p.status === "reconnecting";
    return (
      <ChangeHere
        systems={expected.map((id) => ({ id, name: SYSTEM_NAME[id], source: waiting ? `Getting ${SYSTEM_NAME[id]}’s times` : NO_LIVE_TIMES, rows: [], loading: waiting, timetables: p.timetables?.[id] }))}
      />
    );
  }
  if (!p.view.systems.length) return null;
  const systems = p.view.systems.map((sys): ChangeSystem => {
    const rows = sys.departures
      .filter((d) => Date.parse(d.at) >= p.now - GONE_MS)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .slice(0, CHANGE_ROWS);
    const mixed = rows.some((d) => d.source !== "timetable") && rows.some((d) => d.source === "timetable");
    return {
      id: sys.system,
      name: SYSTEM_NAME[sys.system],
      source: rows.length ? sourceLine(rows, sys, p.now) : (reasonOf(sys) ?? NO_LIVE_TIMES),
      quiet: rows.length ? undefined : quietWords(sys, p.now),
      timetables: p.timetables?.[sys.system],
      rows: rows.map((d): ChangeRow => {
        const t = Date.parse(d.at);
        return {
          line: d.lineName,
          color: swatchColor(sys.system, d.color),
          to: d.destination ?? "",
          at: HHMM.format(t),
          // Whole minutes, never negative: a departure 20 s ago reads "now".
          minutes: Math.max(0, Math.round((t - p.now) / 60_000)),
          timetable: mixed && d.source === "timetable",
        };
      }),
    };
  });
  return <ChangeHere systems={systems} />;
}
