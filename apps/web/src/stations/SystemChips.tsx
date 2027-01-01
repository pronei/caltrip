import { useEffect, useRef, type ReactNode } from "react";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { Chip, SystemTile } from "@caltrip/ui";
import type { StationsList } from "../lib/stationsList";
import { hit, NOUN, type Filter } from "./model";
import s from "./SystemChips.module.css";

type Props = {
  list: StationsList;
  filter: Filter;
  /** Systems with no lines in this week's data: their chips are disabled and say so. */
  empty: readonly SystemId[];
  onSystem: (system: SystemId | "all") => void;
  /** Around a system's chip: where the card of its lines hangs its handlers. */
  wrap?: (system: SystemId, chip: ReactNode) => ReactNode;
};

/** All and the six systems, one chosen at a time, each with how many of its stations match what was typed. */
export function SystemChips({ list, filter, empty, onSystem, wrap }: Props) {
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
        const chip = (
          <Chip
            label={SYSTEM_NAME[system]}
            name={missing ? undefined : `${SYSTEM_NAME[system]}, ${n} ${NOUN[system]}${n === 1 ? "" : "s"}`}
            count={missing ? undefined : n}
            detail={missing ? "Not in this week's data" : undefined}
            leading={<SystemTile system={system} size={24} />}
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
