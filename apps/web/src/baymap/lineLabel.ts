// What a line is called where a rider presses or hears it: on its chip under On the map (WP32), and in the Lines
// view's strip and the drawing's names (WP31, WP30). The owner's ruling of 2026-12-08, as WP26's brief worded it:
// the line's name as riders say it, never a made-up code. Small and pure, with no data of its own.
import type { SystemId } from "@caltrip/data/network";

export type LabelledLine = { id: string; system: SystemId; name: string };

/**
 * "Green", "Blue" (VTA's "Blue Line"), "N", "ACE", "Capitol Corridor", "Larkspur" ("Larkspur - San Francisco Ferry"),
 * "Water Shuttle" ("Oakland Alameda Water Shuttle"), "Triangle" ("Triangle Ferry"). A colour word loses a trailing
 * "Line"; Muni's letter stays a letter; ACE goes by its own initials and Capitol Corridor whole; a ferry route loses a
 * trailing "- San Francisco Ferry" or "Ferry" and a shuttle is named by what it is. Caltrain's one line is "Caltrain".
 */
export function lineLabel(line: LabelledLine): string {
  const name = line.name.trim();
  if (line.system === "caltrain") return "Caltrain";
  if (line.system === "rail") return /altamont commuter express/i.test(name) || line.id === "rail:ace" ? "ACE" : name;
  if (line.system === "ferry") {
    if (/water shuttle$/i.test(name)) return "Water Shuttle";
    return name.replace(/\s*-\s*San Francisco Ferry$/i, "").replace(/\s+Ferry$/i, "").trim();
  }
  return name.replace(/\s+Line$/i, "");
}

const WORD: Partial<Record<SystemId, string>> = { bart: "BART", vta: "VTA", sacrt: "SacRT" };
/** Lines that are a colour or a letter take the word "line" after them when said in full: "Green line", "N line" stays "Muni N". */
const COLOUR = /^(blue|green|grey|gray|orange|red|yellow|purple|silver|brown)$/i;

/**
 * The line said in full, with its system's word first: "BART Green line", "VTA Blue line", "VTA Holly Trolley",
 * "Muni N", "Larkspur ferry", "ACE", "Capitol Corridor", "Caltrain". A chip's accessible name begins with it.
 */
export function lineSaid(line: LabelledLine): string {
  const label = lineLabel(line);
  switch (line.system) {
    case "caltrain":
    case "rail":
      return label;
    case "ferry":
      return `${label} ferry`;
    case "muni":
      return `Muni ${label}`;
    default:
      return `${WORD[line.system]} ${label}${COLOUR.test(label) ? " line" : ""}`;
  }
}

/**
 * What the pane says when a train is let go because its line alone was switched off, as words.ts › vehicleWords' `off`
 * says it for its system (`systemName`, SYSTEM_NAME's): "BART’s Green line is off, so its train is no longer followed.";
 * "The Larkspur - San Francisco Ferry route is off, so the boat is no longer followed." The line's name is the network
 * file's. Here, not in words.ts, since only a chip (lazy, like this module) switches a line off.
 */
export function lineOffSaid(system: SystemId, systemName: string, name: string): string {
  if (system === "ferry") return `The ${name ? `${name} route` : "route"} is off, so the boat is no longer followed.`;
  const line = name ? `${name}${/\bline$/i.test(name) ? "" : " line"}` : "line";
  return `${systemName}’s ${line} is off, so its train is no longer followed.`;
}
