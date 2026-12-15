// For the Lines tests: the drawn sets a rider can reach that the tests hold the picture to.
import { SYSTEMS } from "@caltrip/data/network";
import { defaultDrawn, type DiagramModel } from "./model";

/** The usual four, all six, each system alone, and each system switched off from the usual four and from all six. */
export function drawnSets(m: DiagramModel): [string, ReadonlySet<string>][] {
  const def = defaultDrawn(m);
  const all = new Set(m.lines.map((l) => l.id));
  const ofSystem = (id: string) => m.lines.find((l) => l.id === id)!.system;
  const out: [string, ReadonlySet<string>][] = [
    ["the usual four", def],
    ["all six", all],
    // Ferries switched on beside the usual four: the set the owner's review of 2026-12-15 looked at.
    ["the usual four with ferries", new Set([...def, ...[...all].filter((id) => ofSystem(id) === "ferry")])],
  ];
  for (const sys of SYSTEMS) {
    out.push([`${sys} alone`, new Set([...all].filter((id) => ofSystem(id) === sys))]);
    out.push([`all six but ${sys}`, new Set([...all].filter((id) => ofSystem(id) !== sys))]);
    if ([...def].some((id) => ofSystem(id) === sys)) {
      out.push([`the usual four but ${sys}`, new Set([...def].filter((id) => ofSystem(id) !== sys))]);
    }
  }
  return out;
}
