// Change here: the next departures of each rail or ferry system a Caltrain station connects to. Per system its swatch
// and name, one source line (where the times came from and how old they are), then up to four 40px rows: a 10px dot
// in the line's own colour on an ink casing, the line's name, where it goes, the time and the minutes. Drawn on tokens
// (the canvas's ChangeHere). Part of the Area mode: only ../area.tsx and ../ConnectionsLive.tsx import it.
import type { SystemId } from "@caltrip/data/network";
import { Skeleton, TimeDisplay } from "@caltrip/ui";
import type { ReactElement } from "react";
import { cx } from "../../map/format";
import a from "./area.module.css";

/** Rows per system. */
export const CHANGE_ROWS = 4;

export type ChangeRow = {
  line: string;
  /** The line's own colour, or its system's token where it has none (../network.ts › swatchColor). */
  color: string;
  /** Where it goes; empty when the feed doesn't say. */
  to: string;
  /** "18:02", on the line's clock. */
  at: string;
  /** Whole minutes from now; 0 is "now"; null leaves them out. */
  minutes: number | null;
  /** A timetable row among live ones: it says so in words. */
  timetable?: boolean;
};

export type ChangeSystem = {
  id: SystemId;
  name: string;
  /** One line: where the times came from and how old they are, or why there are none. */
  source: string;
  rows: ChangeRow[];
  /** The times are on their way: a skeleton under the source line. */
  loading?: boolean;
};

/** The source line's first words, up to its first comma or colon, are its strong part: "Live from 511, 12 seconds ago". */
function sourceWords(source: string) {
  const m = /^([^,:]+)([,:][\s\S]*)?$/.exec(source);
  return m ? <><strong>{m[1]}</strong>{m[2] ?? ""}</> : source;
}

export function ChangeHere(p: { systems: ChangeSystem[] }): ReactElement {
  return (
    <div className={a.changes}>
      {p.systems.map((sys) => (
        <div key={sys.id} className={a.ch} data-change-system={sys.id}>
          <div className={a.chHead}>
            <span className={cx(a.swatch, a[`swatch_${sys.id}`])} aria-hidden="true" />
            <h4 className={a.chName}>{sys.name}</h4>
            <p className={a.chSrc} data-change-source="">{sourceWords(sys.source)}</p>
          </div>
          {sys.rows.length ? (
            <ul className={a.chRows} aria-label={`${sys.name}, next departures`}>
              {sys.rows.slice(0, CHANGE_ROWS).map((r, k) => (
                <li key={`${r.line}-${r.at}-${r.to}-${k}`} className={a.chRow} data-change-row="">
                  {/* The spaces between the parts are text, so the row reads as words; flex and grid drop them from the layout. */}
                  <span className={a.chWhat}>
                    <span className={a.line}><span className={a.dot} style={{ background: r.color }} aria-hidden="true" data-line-dot="" />{r.line}</span>
                    {r.to ? <>{" "}<span className={a.to}>to {r.to}</span></> : null}
                    {r.timetable ? <>{" "}<span className={a.tag}>· timetable</span></> : null}
                  </span>
                  {" "}<TimeDisplay time={r.at} />{" "}
                  <span className={a.chIn}>{r.minutes === null ? null : r.minutes === 0 ? "now" : <>in <span className={a.mono}>{r.minutes}</span> min</>}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {sys.loading ? <div className={a.chWait}><Skeleton variant="row" count={3} /></div> : null}
        </div>
      ))}
    </div>
  );
}
