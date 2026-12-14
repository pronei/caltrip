// A system's lines as the kit's Chips, for its card under On the map while the card is pinned open (WP32, board 27):
// pressed when the line is drawn, in the key's order (server.ts › systemLines, by network.ts › byKeyName). The island
// loads this with import() once it has hydrated (../lineParts.ts) and hands it to OnTheMap, so neither the chips nor
// ../lineLabel are in any map page's first script (e2e/map-modes.spec.ts pins that). Without script there are none:
// each system's plain key lists its lines.
// It imports no value the first script has (the system's name comes in a prop): one would be cut into a chunk of its own.
import type { SystemId } from "@caltrip/data/network";
import { Chip } from "@caltrip/ui";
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
    <ul role="group" aria-label={chipsLabel(system, name)} data-line-chips={system}>
      {lines.map((l) => {
        const line = { id: l.id, system, name: l.name };
        const on = drawn(l.id);
        return (
          <li key={l.id}>
            <Chip label={lineLabel(line)} name={`${lineSaid(line)}, ${on ? "shown" : "hidden"}`} color={l.color} pressed={on} onPress={() => onLine(l.id, !on)} />
          </li>
        );
      })}
    </ul>
  );
}
