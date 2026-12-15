// Everything the line switches need beyond the first paint (WP32), as one chunk the island loads with import() once it
// has hydrated (islands/BayMap.tsx): the rule both kinds of switch go through and the lines kept on the device
// (./lineSwitch.ts), the chips that press it and what a card says with some of its lines off (./pane/LineChips.tsx),
// and the words for a train let go with its line (./lineLabel.ts). None of it is in any map page's first script (e2e/map-modes.spec.ts, lines/Diagram.test.tsx).
import type { SystemId } from "@caltrip/data/network";
import { lineOffSaid } from "./lineLabel";
import type { Drawn } from "./lineSwitch";

export { loadLines, saveLines, switched } from "./lineSwitch";
export { lineCards } from "./pane/LineChips";
// For the Lines drawing (lines/lineName.ts), which words its lines as the chips do.
export { lineLabel } from "./lineLabel";

/**
 * The words for a picked train (of `system`, on `line`) that a press has let go by switching its line alone off, or
 * null: its system still on, the line drawn before (`was`) and off now. Its system switched off says it its own way.
 */
export function letGo(system: SystemId | null, line: string | null, was: ReadonlySet<string>, now: Drawn, names: Record<SystemId, string>, lines: Partial<Record<SystemId, readonly { id: string; name: string }[]>>): string | null {
  if (!system || !line || !now.systems[system] || was.has(line) || !now.off.has(line)) return null;
  return lineOffSaid(system, names[system], lines[system]?.find((l) => l.id === line)?.name ?? "");
}
