import { useEffect, useRef, type ReactNode } from "react";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { Chip, Icon, SystemTile } from "@caltrip/ui";
import type { StationsList } from "../lib/stationsList";
import { hit, linesOf, NOUN, type Filter } from "./model";
import s from "./SystemChips.module.css";

type Props = {
  list: StationsList;
  filter: Filter;
  /** Systems with no lines in this week's data: their chips are disabled and say so. */
  empty: readonly SystemId[];
  /** The system whose card of lines is showing. */
  open?: SystemId | null;
  onSystem: (system: SystemId | "all") => void;
  /** Around a system's chip: where the card of its lines hangs its handlers. */
  wrap?: (system: SystemId, chip: ReactNode) => ReactNode;
};

/** All and the six systems, one chosen at a time, each with how many of its stations match what was typed. */
export function SystemChips({ list, filter, empty, open = null, onSystem, wrap }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const typed = filter.q.trim();
  const counts = new Map<SystemId, number>();
  for (const x of list.stations) if (!typed || hit(x.name, typed)) counts.set(x.system, (counts.get(x.system) ?? 0) + 1);
  const all = [...counts.values()].reduce((a, b) => a + b, 0);

  // On a phone the chips scroll sideways: the chosen one comes wholly into the row. The page itself never scrolls.
  useEffect(() => {
    const chip = row.current?.querySelector(`[data-chip="${filter.system}"]`);
    if (!row.current || !chip || row.current.scrollWidth <= row.current.clientWidth) return;
    const a = chip.getBoundingClientRect(), b = row.current.getBoundingClientRect(), edge = 16;
    if (a.right > b.right - edge) row.current.scrollLeft += a.right - b.right + edge;
    else if (a.left < b.left + edge) row.current.scrollLeft += a.left - b.left - edge;
  }, [filter.system]);

  return (
    <div ref={row} role="group" aria-label="Systems" className={`${s.chips} ct-js-only`}>
      <span data-chip="all"><Chip label="All" name={`All, ${all} station${all === 1 ? "" : "s"}`} count={all} pressed={filter.system === "all"} onPress={() => onSystem("all")} /></span>
      {SYSTEMS.map((system) => {
        const n = counts.get(system) ?? 0, missing = empty.includes(system);
        const lines = linesOf(list, system), on = lines.filter((i) => !filter.off.has(list.lines[i]!.id)).length;
        const noun = system === "ferry" ? "routes" : "lines", some = `${on} of ${lines.length} ${noun}`;
        // A system with several lines has a card of switches: the chevron shows it, and the name says it. The name holds
        // the chip's words in the order they are seen ("BART 50 4 of 6 lines"), so a rider can say them (WCAG 2.5.3).
        const card = lines.length > 1, partly = card && on < lines.length;
        const name = [SYSTEM_NAME[system], partly ? `${n}` : `${n} ${NOUN[system]}${n === 1 ? "" : "s"}`, ...(card ? [partly ? some : `${lines.length} ${noun}`, `switches ${open === system ? "shown" : "hidden"}`] : [])].join(", ");
        const chip = (
          <Chip
            label={SYSTEM_NAME[system]}
            name={missing ? undefined : name}
            count={missing ? undefined : n}
            detail={missing ? "Not in this week's data" : partly ? some : undefined}
            leading={<SystemTile system={system} size={24} />}
            trailing={card ? <span className={s.chevron} data-open={open === system ? "" : undefined}><Icon name="chevron-down" size={16} /></span> : undefined}
            pressed={filter.system === system}
            disabled={missing}
            onPress={() => onSystem(system)}
          />
        );
        return <span key={system} data-chip={system}>{wrap ? wrap(system, chip) : chip}</span>;
      })}
    </div>
  );
}
