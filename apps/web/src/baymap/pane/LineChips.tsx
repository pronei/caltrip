// A system's lines as the kit's Chips, for its card under On the map while the card is pinned open (WP32, board 27):
// pressed when the line is drawn, in the key's order (server.ts › systemLines, by network.ts › byKeyName). The island
// loads this with import() once it has hydrated (../lineParts.ts) and hands it to OnTheMap, so neither the chips nor
// ../lineLabel are in any map page's first script (e2e/map-modes.spec.ts pins that). Without script there are none:
// each system's plain key lists its lines.
// It imports no value the first script has (the system's name comes in a prop): one would be cut into a chunk of its own.
// With the chips comes what a card says while some of its lines are off (lineCards): no line can be off before this
// chunk arrives, so the Bay's first script carries only the counts that need none off.
import type { NetworkSystemStatus } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { Chip } from "@caltrip/ui";
import type { ReactNode } from "react";
import { lineLabel, lineSaid } from "../lineLabel";
import type { SystemLine } from "../server";

export type LineChipsProps = {
  system: SystemId;
  /** The system's name, as its card says it ("BART"). */
  name: string;
  /** The system's lines, in key order, each with its own colour (its system's token where the agency has none). */
  lines: SystemLine[];
  /** The line is drawn: its system is on and the line isn't switched off. */
  drawn(id: string): boolean;
  /** A chip pressed: that line on or off, through the one rule (../lineSwitch.ts › switched). */
  onLine(id: string, on: boolean): void;
};

/** "BART lines on the map", "Ferry routes on the map". */
export const chipsLabel = (system: SystemId, name: string): string => (system === "ferry" ? "Ferry routes on the map" : `${name} lines on the map`);

/**
 * One chip a line, each a real button with `aria-pressed`, named "BART Green line, shown" or "…, hidden". A system that
 * is off shows every chip unpressed, none disabled: pressing one switches the system on with that line alone.
 */
export function LineChips({ system, name, lines, drawn, onLine }: LineChipsProps) {
  return (
    <div role="group" aria-label={chipsLabel(system, name)} data-line-chips={system}>
      {lines.map((l) => {
        const line = { id: l.id, system, name: l.name };
        const on = drawn(l.id);
        return <Chip key={l.id} label={lineLabel(line)} name={`${lineSaid(line)}, ${on ? "shown" : "hidden"}`} color={l.color} pressed={on} onPress={() => onLine(l.id, !on)} />;
      })}
    </div>
  );
}

/**
 * What the line switches give a system's card (./OnTheMap.tsx): `chips` for a system with more than one line; with
 * some of them off, `some`, the words before its count ("5 of ", for "5 of 6 lines"), and `status`, its row counting
 * only the drawn lines' trains, from the view's vehicles (the row's own count while there is no view).
 */
export type LineCard = { chips?: ReactNode; some?: string; status?: NetworkSystemStatus };
export type LineCardOf = (system: SystemId, name: string, lines: SystemLine[], on: boolean, status?: NetworkSystemStatus) => LineCard;

/** Each card's line parts, for the lines switched `off`, a chip's press (`onLine`) and the view's `vehicles`. */
export function lineCards(off: ReadonlySet<string>, onLine: LineChipsProps["onLine"], vehicles?: readonly { system: SystemId; line: string }[] | null): LineCardOf {
  return (system, name, lines, on, status) => {
    const drawn = (id: string) => on && !off.has(id);
    const shown = lines.filter((l) => drawn(l.id)).length;
    const some = on && shown < lines.length;
    return {
      chips: lines.length > 1 ? <LineChips system={system} name={name} lines={lines} drawn={drawn} onLine={onLine} /> : undefined,
      some: some ? `${shown} of ` : undefined,
      status: some && status && vehicles ? { ...status, vehicles: vehicles.filter((v) => v.system === system && drawn(v.line)).length } : status,
    };
  };
}
