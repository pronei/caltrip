import type { Place, PlaceKind } from "./types.ts";

/** Lower case, accents and apostrophes gone, everything else not a letter or digit a single space. */
export function fold(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Words riders add that the gazetteer's names don't carry ("Mission District", "San Mateo, CA"): a query without them is tried too. */
const FILLER = new Set(["the", "district", "neighborhood", "neighbourhood", "area", "city", "of", "ca", "california", "usa"]);

/** Among equally good matches, the kinds people most likely mean come first. */
const KIND_ORDER: PlaceKind[] = ["city", "town", "airport", "university", "neighbourhood", "stadium", "station", "attraction", "museum", "venue", "hospital", "college", "shopping", "park", "zip"];
const kindRank = (k: PlaceKind) => { const i = KIND_ORDER.indexOf(k); return i < 0 ? KIND_ORDER.length : i; };

type Indexed = { place: Place; labels: string[]; order: number };
const indexes = new WeakMap<readonly Place[], Indexed[]>();
function index(places: readonly Place[]): Indexed[] {
  let idx = indexes.get(places);
  if (!idx) indexes.set(places, (idx = places.map((place, order) => ({ place, labels: [place.name, ...(place.alt ?? [])].map(fold), order }))));
  return idx;
}

/** 0 the whole name, 1 the name's start, 2 a word's start, 3 anywhere, 4 every word somewhere; -1 no match. */
function tier(label: string, q: string, words: string[]): number {
  if (label === q) return 0;
  if (label.startsWith(q)) return 1;
  if ((" " + label).includes(" " + q)) return 2;
  if (label.includes(q)) return 3;
  if (words.length > 1 && words.every((w) => (" " + label).includes(" " + w))) return 4;
  return -1;
}

/** Best tier per place for one folded query, plus `penalty`. */
function score(q: string, idx: Indexed[], penalty: number, into: Map<Indexed, number>) {
  const words = q.split(" ");
  for (const e of idx) {
    let best = -1;
    for (const l of e.labels) { const t = tier(l, q, words); if (t >= 0 && (best < 0 || t < best)) best = t; }
    if (best >= 0 && !(into.get(e)! <= best + penalty)) into.set(e, best + penalty);
  }
}

/**
 * Places whose name or `alt` name matches what was typed, best first: case and accents folded; whole names,
 * then prefixes, then word starts, then substrings; a five-digit query matches ZIP codes only. Equal matches
 * keep the gazetteer's order, so results are stable.
 *
 * `far` says which places are out of reach of the line: among equally good matches (same tier) a place within reach
 * ranks above a far one, whatever its kind, so "mission district" lists Mission Bay before Mission Springs, 18 miles off.
 */
export function matchPlaces(query: string, places: readonly Place[], limit = 5, far?: (place: Place) => boolean): Place[] {
  const q = fold(query);
  if (!q || limit <= 0) return [];
  if (/^\d{5}$/.test(q)) return places.filter((p) => p.kind === "zip" && p.name === q).slice(0, limit);
  const idx = index(places);
  const hits = new Map<Indexed, number>();
  score(q, idx, 0, hits);
  // Without the filler words, a match ranks half a tier lower: "Mission" for "mission district" beats
  // "Mission San Jose District", which only has both words apart.
  const trimmed = q.split(" ").filter((w) => !FILLER.has(w)).join(" ");
  if (trimmed && trimmed !== q) score(trimmed, idx, 0.5, hits);
  const remote = new Map<Indexed, number>();
  const away = (e: Indexed) => { let v = remote.get(e); if (v === undefined) remote.set(e, (v = far?.(e.place) ? 1 : 0)); return v; };
  return [...hits]
    .sort(([a, ta], [b, tb]) => ta - tb || (far ? away(a) - away(b) : 0) || kindRank(a.place.kind) - kindRank(b.place.kind) || a.labels[0]!.length - b.labels[0]!.length || a.order - b.order)
    .slice(0, limit)
    .map(([e]) => e.place);
}
