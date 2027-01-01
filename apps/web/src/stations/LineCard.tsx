import { useEffect, useState, type CSSProperties } from "react";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { SystemTile, Toggle } from "@caltrip/ui";
import { systemLinesLabel } from "../lib/system";
import type { StationsList } from "../lib/stationsList";
import { linesOf } from "./model";
import type { LineCardApi } from "./useLineCard";
import s from "./LineCard.module.css";

type Props = {
  list: StationsList;
  system: SystemId;
  off: ReadonlySet<string>;
  leaving: boolean;
  /** The chip it hangs from. */
  anchor: HTMLElement | null;
  /** It closes by a tap elsewhere, not by moving away. */
  touch: boolean;
  onSwitch(lines: readonly string[], on: boolean): void;
  handlers: LineCardApi["card"];
};

/** Under the chip's left edge, kept inside the row; `--at` is where that is on the screen, for how tall the list may be. */
function placeOf(anchor: HTMLElement | null): CSSProperties {
  const row = anchor?.offsetParent as HTMLElement | null;
  if (!anchor || !row) return {};
  const top = anchor.offsetTop + anchor.offsetHeight;
  return { "--left": `${anchor.offsetLeft}px`, "--top": `${top}px`, "--at": `${Math.max(0, Math.round(row.getBoundingClientRect().top + top))}px` } as CSSProperties;
}

/** A system's lines, each with a switch that takes its group out of the list or puts it back. */
export function LineCard({ list, system, off, leaving, anchor, touch, onSwitch, handlers }: Props) {
  const [, again] = useState(0);
  useEffect(() => {
    const onResize = () => again((n) => n + 1);
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);
  const lines = linesOf(list, system).map((i) => list.lines[i]!);
  const ids = lines.map((l) => l.id), on = ids.filter((id) => !off.has(id)).length;
  return (
    <div className={s.card} data-line-card="" role="group" aria-label={`${SYSTEM_NAME[system]} lines`} style={placeOf(anchor)} inert={leaving || undefined} {...handlers}>
      <div className={`${s.box} ${leaving ? `${s.out} ct-depart` : "ct-arrive"}`}>
        <div className={s.head}>
          <SystemTile system={system} size={24} />
          <p className="ct-text-heading">{systemLinesLabel(system)}</p>
          <p className={s.count}><span className={s.figure}>{on}</span> of <span className={s.figure}>{ids.length}</span> on</p>
        </div>
        <ul className={s.lines} key={system}>
          {lines.map((l) => (
            <li key={l.id}>
              <span className={s.dot} style={{ "--line": l.color } as CSSProperties} aria-hidden="true" />
              <Toggle label={l.label} description={l.ends} checked={!off.has(l.id)} onChange={(v) => onSwitch([l.id], v)} />
            </li>
          ))}
        </ul>
        <div className={s.foot}>
          <button type="button" className={s.button} aria-disabled={on === ids.length} onClick={() => on < ids.length && onSwitch(ids, true)}>All on</button>
          <button type="button" className={s.button} aria-disabled={on === 0} onClick={() => on > 0 && onSwitch(ids, false)}>All off</button>
          <p className={s.hint}>{touch ? "Tap anywhere else to close" : "Move away to close"}</p>
        </div>
      </div>
    </div>
  );
}
