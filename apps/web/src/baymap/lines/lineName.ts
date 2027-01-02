// How a line is worded on the Lines diagram: the system's word comes first ("BART Blue", "VTA Blue", "Muni N"),
// with short forms for end chips and grouped bundle labels, from ../lineLabel.ts (WP32), as the line chips word them.
// Through ../lineParts.ts, the chunk the island loads after hydration on every map page: so the words share that
// chunk instead of being cut into one of their own, which each loader would have to name (and the core's is one).
import type { SystemId } from "@caltrip/data/network";
import { lineLabel } from "../lineParts";

export type NamedLine = { id: string; system: SystemId; name: string };

/** The system's short word shown ahead of a line's own name on the diagram. Regional rail lines name themselves. */
export function systemWord(system: SystemId): string {
  switch (system) {
    case "caltrain":
      return "Caltrain";
    case "bart":
      return "BART";
    case "vta":
      return "VTA";
    case "muni":
      return "Muni";
    case "sacrt":
      return "SacRT";
    case "ferry":
      return "Ferry";
    case "rail":
      return "";
  }
}

/**
 * Short label for end chips and alongside the system word ("Blue", "N", "ACE", "Larkspur", "Water Shuttle"): the line
 * as riders say it, the same words its chip under On the map carries (../lineLabel.ts).
 */
export function lineShort(line: NamedLine): string {
  return lineLabel(line);
}

/** Full name as written on the diagram ("BART Blue", "VTA Blue", "Muni N", "ACE", "Ferry Vallejo"). */
export function linePictureName(line: NamedLine): string {
  if (line.system === "caltrain") return "Caltrain";
  const sys = systemWord(line.system);
  const short = lineShort(line);
  return sys ? `${sys} ${short}` : short;
}
