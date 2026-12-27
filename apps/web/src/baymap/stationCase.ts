// The casing of the network file's station names, put right as the page's network is built (./server.ts, at build time
// only): the committed file was written before the builder kept initialisms ("Ucsf / Chase Center", "Sfo"). The builder's
// rule is tools/map/lib/names.mjs › fixCase; this is the same one, held to it by stationCase.test.ts, and it changes
// nothing in a file the fixed builder wrote.
const INITIALISMS = new Set(["ACE", "BART", "CCSF", "NASA", "SF", "SFO", "UCSF", "VTA"]);
const WORDS = new Map([["mckee", "McKee"], ["of", "of"]]);
/** Whole names that are an airport's code. */
const CODES = new Set(["OAK"]);

export function fixCase(name: string): string {
  if (CODES.has(name.toUpperCase())) return name.toUpperCase();
  return name.replace(/[A-Za-z0-9']+/g, (w) => {
    const up = w.toUpperCase(), low = w.toLowerCase();
    if (INITIALISMS.has(up)) return up;
    return /^\d+(st|nd|rd|th)$/.test(low) ? low : (WORDS.get(low) ?? w);
  });
}
