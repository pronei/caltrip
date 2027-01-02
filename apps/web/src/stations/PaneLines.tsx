import type { CSSProperties } from "react";
import { SYSTEM_NAME } from "@caltrip/data/network";
import { systemInWords } from "../lib/system";
import type { PaneFile } from "../lib/stationPane";
import c from "./PaneConnections.module.css";
import s from "./StationPane.module.css";

/**
 * The lines that stop at another system's station, and that Caltrip has no times for them. Times for one station are the
 * live service's `stop/<id>` view (WP25, #232), which isn't built: when it is, they go in each line's row here. A station
 * whose trains let nobody on or off has no times either, and says that instead.
 */
export function PaneLines({ file }: { file: PaneFile }) {
  return (
    <section className={s.section} aria-labelledby="pane-lines">
      <h3 id="pane-lines" className="ct-text-heading">Lines here</h3>
      {file.lines.length ? (
        <ul className={s.card} aria-label={`${SYSTEM_NAME[file.system]} lines here`}>
          {file.lines.map((l) => (
            <li key={l.said} className={c.row}>
              <span className={c.dot} style={{ "--line": l.color } as CSSProperties} aria-hidden="true" />
              <span className={c.words}>
                <span className={c.name}>{l.label}</span>
                <span className={c.what}>{l.ends}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <p>No line's list has this stop. Each lists its stops one way, and this one is served only on the way back, or by some trips.</p>}
      <p>{file.closed ? "Trains stop here without letting riders on or off, by the published schedule." : `Caltrip has no departure times for ${systemInWords(file.system)} yet.`}</p>
    </section>
  );
}
