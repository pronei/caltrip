// What the sheets of all three modes share. The sheets themselves are one module per mode, so a page's first script
// holds only its own (./modes.ts): the Bay's in ./bay.tsx, a snapped station's Area in ./area.tsx, the Station view's
// in ./station.tsx. Keep this file small and free of any one mode's parts: every map page loads it at first.
import type { ReactNode } from "react";

/** The map's timetable while it isn't here: still on its way, or it couldn't load. */
export type TimetableWait = "loading" | "failed";

/** Where every Caltrain train is when the page can't show them. */
const TIMETABLE = <>The <a href="/timetable">timetable</a> has every train.</>;

/**
 * What failed when the map's timetable couldn't load: the timetable, by name (#240). Not the positions or the
 * departures: 511's positions may still be in the list beside it.
 */
export const TIMETABLE_FAILED = "The timetable couldn’t load here";

/**
 * Before the timetable arrives: "Loading…" where script runs; without script, what needs it and where the times are.
 * Once it has failed to load (`failed`), that it failed, and where every train is, so nothing says it is loading for
 * ever and nothing blames what did load.
 */
export function untilTimetable(what: string, failed = false): ReactNode {
  if (failed) return <>{TIMETABLE_FAILED}. Every train is on the <a href="/timetable">Timetable page</a>.</>;
  return (
    <>
      <span className="ct-js-only">Loading the timetable…</span>
      <span className="ct-nojs-only">{what} need script. {TIMETABLE}</span>
    </>
  );
}

/** Without script, in untilTimetable's words: what needs it, and (`timetable`, for Caltrain's) where its times are. */
export function needsScript(what: string, timetable = false): ReactNode {
  return timetable ? <>{what} need script. {TIMETABLE}</> : `${what} need script.`;
}
