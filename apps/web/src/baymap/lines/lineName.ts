// How a line is worded on the Lines diagram: the system's word comes first ("BART Blue", "VTA Blue", "Muni N"),
// with short forms for end chips and grouped bundle labels. Stage 3 makes this read baymap/lineLabel.ts.
import type { SystemId } from "@caltrip/data/network";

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
    case "ferry":
      return "Ferry";
    case "rail":
      return "";
  }
}

/** Short label for end chips and alongside the system word ("Blue", "N", "ACE", "Larkspur", "Water Shuttle"). */
export function lineShort(line: NamedLine): string {
  if (line.system === "caltrain") return "Caltrain";
  if (line.system === "vta") return line.name.replace(/\s+Line$/i, "");
  if (line.system === "rail") {
    if (line.id === "rail:ace" || /altamont commuter express/i.test(line.name)) return "ACE";
    return line.name;
  }
  if (line.system === "ferry") {
    if (/water shuttle/i.test(line.name)) return "Water Shuttle";
    if (/triangle/i.test(line.name)) return "Triangle";
    return line.name.replace(/\s*-\s*San Francisco Ferry$/i, "").trim();
  }
  return line.name;
}

/** Full name as written on the diagram ("BART Blue", "VTA Blue", "Muni N", "ACE", "Ferry Vallejo"). */
export function linePictureName(line: NamedLine): string {
  if (line.system === "caltrain") return "Caltrain";
  const sys = systemWord(line.system);
  const short = lineShort(line);
  return sys ? `${sys} ${short}` : short;
}
