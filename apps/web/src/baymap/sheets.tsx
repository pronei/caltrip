// What the sheets of all three modes share. The sheets themselves are one module per mode, so a page's first script
// holds only its own (./modes.ts): the Bay's in ./bay.tsx, a snapped station's Area in ./area.tsx, the Station view's
// in ./station.tsx. Keep this file small and free of any one mode's parts: every map page loads it at first.
import type { ReactNode } from "react";

/** Before the timetable arrives: "Loading…" where script runs; without script, what needs it and where the times are. */
export function untilTimetable(what: string): ReactNode {
  return (
    <>
      <span className="ct-js-only">Loading the timetable…</span>
      <span className="ct-nojs-only">{what} need script. The <a href="/timetable">timetable</a> has every train.</span>
    </>
  );
}
