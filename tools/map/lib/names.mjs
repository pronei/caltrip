// How a stop's name is cased. Feeds write some names in capitals ("UCSF / CHASE CENTER"); those are title-cased, and
// in every name the initialisms keep their capitals and an ordinal its small letters. The map applies the same rule to
// the committed network file (apps/web/src/baymap/stationCase.ts, whose test holds the two to one answer).

/**
 * Written in capitals inside any name. Add one when a feed brings a new one. CCSF waits: "Ocean Ave/CCSF Pedestrian
 * Bridge" is wider, and on the Lines diagram it then crosses the K and M unless its station in
 * packages/data/diagram/layout.json gets `"wrap": 18`.
 */
const INITIALISMS = ["ACE", "BART", "CCSF", "NASA", "SF", "SFO", "UCSF", "VTA"];
/** Words cased their own way. */
const WORDS = new Map([["mckee", "McKee"], ["of", "of"]]);
/** Whole names that are an airport's code: a word of one inside a longer name is a word ("Oak St"). */
const CODES = ["OAK"];

/** A name with its initialisms, ordinals and odd words cased right; the rest as it was. Applying it twice changes nothing. */
export function fixCase(name) {
  if (CODES.includes(name.toUpperCase())) return name.toUpperCase();
  return name.replace(/[A-Za-z0-9']+/g, (w) => {
    const up = w.toUpperCase(), low = w.toLowerCase();
    if (INITIALISMS.includes(up)) return up;
    if (/^\d+(st|nd|rd|th)$/.test(low)) return low;
    return WORDS.get(low) ?? w;
  });
}

/** A stop's name as riders read it: one all in capitals in title case, then `fixCase`. */
export const titleCase = (s) => fixCase(s === s.toUpperCase() ? s.toLowerCase().replace(/(?<![\w'])[a-z]/g, (c) => c.toUpperCase()) : s);
