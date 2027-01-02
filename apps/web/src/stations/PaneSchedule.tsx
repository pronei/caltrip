import { Skeleton } from "@caltrip/ui";
import type { PaneFile } from "../lib/stationPane";
import c from "./PaneConnections.module.css";
import d from "./PaneDepartures.module.css";
import { EACH_WAY, Scheduled, type ScheduledLook } from "./Scheduled";
import s from "./StationPane.module.css";

const LOOK: ScheduledLook = { way: d.way!, label: d.label!, dot: c.dot!, rows: s.card!, row: c.row!, words: c.words!, what: c.what!, strong: d.none!, small: d.why! };

/** The next scheduled departures at the pane's station, and the way to its page, which has the whole day's. */
export function PaneSchedule({ file }: { file: PaneFile }) {
  return (
    <section className={s.section} aria-labelledby="pane-departures">
      <div className={d.top}>
        <h3 id="pane-departures" className="ct-text-heading">Departures</h3>
        <a className={`ct-more ${d.board}`} href={file.href}>The whole day</a>
      </div>
      <Scheduled url={file.schedule!} fares={file.fares} look={LOOK} heading="h4" waiting={<Skeleton variant="row" count={EACH_WAY} />} />
    </section>
  );
}
