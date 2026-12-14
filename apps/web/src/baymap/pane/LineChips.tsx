// A system's lines as the kit's Chips, for its card under On the map while the card is pinned open (WP32, board 27):
// pressed when the line is drawn, in the key's order (server.ts › systemLines, by network.ts › byKeyName). OnTheMap
// loads this with import() when a card is first pinned, so neither the chips nor ../lineLabel are in any map page's
// first script (e2e/map-modes.spec.ts pins that). Without script there are none: each system's plain key lists its lines.
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { Chip } from "@caltrip/ui";
import { lineLabel, lineSaid } from "../lineLabel";
import type { SystemLine } from "../server";

export type LineChipsProps = {
  system: SystemId;
  /** The system's lines, in key order, each with its own colour (its system's token where the agency has none). */
  lines: SystemLine[];
  /** The line is drawn: its system is on and the line isn't switched off. */
  drawn(id: string): boolean;
  /** A chip pressed: that line on or off, through the one rule (../systems.ts › switched). */
  onLine(id: string, on: boolean): void;
};

/** "BART lines on the map", "Ferry routes on the map". */
export const chipsLabel = (system: SystemId): string => (system === "ferry" ? "Ferry routes on the map" : `${SYSTEM_NAME[system]} lines on the map`);

/**
 * One chip a line, each a real button with `aria-pressed`, named "BART Green line, shown" or "…, hidden". A system that
 * is off shows every chip unpressed, none disabled: pressing one switches the system on with that line alone.
 */
export function LineChips({ system, lines, drawn, onLine }: LineChipsProps) {
  return (
    <ul role="group" aria-label={chipsLabel(system)} data-line-chips={system}>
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
