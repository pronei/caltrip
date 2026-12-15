// The strip's rows (WP31, board 26): one line stop by stop, each train between the two stops it is between or after the
// stop it stands at, and folds of three or more quiet street stops that never fold round a train. Pure, with no data of
// its own, so ./strip.test.ts pins every case; ./Strip.tsx draws the rows.
import type { SystemId } from "@caltrip/data/network";
import type { DiagramModel, DiagramStation } from "./model";

/** A train as the strip places it: where the view says it stands, or the stops it is between. */
export type StripTrain = {
  id: string;
  /** The stop it stands at. */
  standing?: string;
  prev?: string;
  next?: string;
  /** Travelling toward the line's start (the view's `reverse`), for a train with only one of its stops known. */
  reverse?: boolean;
};

export type StripRow =
  | { kind: "stop"; station: string }
  | { kind: "train"; id: string; standing: boolean; down: boolean }
  | { kind: "fold"; stations: string[] };

/**
 * Where a train sits among `stops` (station ids in the line's order): `at` is the stop it stands at, `gap` the index
 * of the stop it is after (between `gap` and `gap + 1`); `down` when it travels toward the line's end. A train neither
 * of whose stops is on the line has no place: no row is invented for it.
 */
export function placeTrain(stops: readonly string[], t: StripTrain): { at?: number; gap?: number; down: boolean } | null {
  const i = (id?: string) => (id ? stops.indexOf(id) : -1);
  const s = i(t.standing), p = i(t.prev), n = i(t.next);
  const down = p >= 0 && n >= 0 && p !== n ? n > p : !t.reverse;
  if (s >= 0) return { at: s, down };
  if (p >= 0 && n >= 0 && p !== n) {
    // Between two stops next to each other, or the last stop before the next one when it passes stops by.
    return { gap: down ? n - 1 : n, down };
  }
  if (n >= 0) {
    const gap = down ? n - 1 : n;
    return gap < 0 || gap >= stops.length - 1 ? { at: n, down } : { gap, down };
  }
  if (p >= 0) {
    const gap = down ? p : p - 1;
    return gap < 0 || gap >= stops.length - 1 ? { at: p, down } : { gap, down };
  }
  return null;
}

/** A stop a run may fold: Muni's or VTA's street stop (rank 2) that changes for nothing and doesn't end the line. */
export function quiet(st: Pick<DiagramStation, "system" | "rank" | "change">): boolean {
  return (st.system === "muni" || st.system === "vta") && st.rank === 2 && !st.change.length;
}

const FOLD_AT = 3;

/**
 * The rows, top to bottom: each stop, the trains standing at it, then the trains after it on the way to the next. A
 * run of FOLD_AT or more stops for which `canFold` holds, with no train standing at any of them or between them,
 * folds into one row; the first and last stop of the line never fold, nor does anything in `keep` (a picked stop).
 */
export function stripRows(
  stops: readonly string[],
  trains: readonly StripTrain[],
  o: { canFold?: (station: string) => boolean; keep?: ReadonlySet<string> } = {},
): StripRow[] {
  const at = new Map<number, StripRow[]>(), after = new Map<number, StripRow[]>();
  for (const t of [...trains].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))) {
    const where = placeTrain(stops, t);
    if (!where) continue;
    const row: StripRow = { kind: "train", id: t.id, standing: where.at !== undefined, down: where.down };
    const into = where.at !== undefined ? at : after;
    const k = where.at ?? where.gap!;
    into.set(k, [...(into.get(k) ?? []), row]);
  }
  const busy = (k: number) => at.has(k);
  const folds = (k: number) =>
    k > 0 && k < stops.length - 1 && !busy(k) && !o.keep?.has(stops[k]!) && Boolean(o.canFold?.(stops[k]!));
  const rows: StripRow[] = [];
  let k = 0;
  while (k < stops.length) {
    // A run that may fold: quiet stops in a row, with nothing standing at them and nothing between them.
    let end = k;
    while (end < stops.length && folds(end) && (end === k || !after.has(end - 1))) end++;
    if (end - k >= FOLD_AT) {
      rows.push({ kind: "fold", stations: stops.slice(k, end) });
      // The trains after the run's last stop are on their way to the next: they follow the fold.
      rows.push(...(after.get(end - 1) ?? []));
      k = end;
      continue;
    }
    rows.push({ kind: "stop", station: stops[k]! }, ...(at.get(k) ?? []), ...(after.get(k) ?? []));
    k++;
  }
  return rows;
}

/** The words a train's row says: the line and where it is going, where it is, how that is known. */
export type RowWords = {
  /** "To Daly City" over the row; the line's name where the view gives no destination ("Green line"). */
  to: string;
  standing: boolean;
  /** "Estimated from BART’s stop times, 20 seconds ago". */
  how: string;
  /** The row in one sentence for a screen reader. */
  said: string;
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A row's words, every one from the view's vehicle and the network file's names (words.ts › otherTrainParts gives
 * `where` and `how`): "Green line to Daly City, between Union City and South Hayward, estimated from BART’s stop
 * times, 20 seconds ago". A part the view doesn't give is left out.
 */
export function rowWords(line: string, v: { destination?: string; standing?: string }, parts: { where: string | null; how: string }): RowWords {
  const to = v.destination ? `to ${v.destination}` : "";
  const head = [line, to].filter(Boolean).join(" ");
  return {
    to: to ? capital(to) : line,
    standing: Boolean(v.standing),
    how: capital(parts.how),
    said: [head, parts.where, parts.how].filter(Boolean).join(", "),
  };
}

/** A colour that riders say with "line" after it: BART's and VTA's lines named by colour. */
const COLOUR = /^(blue|green|grey|gray|orange|red|yellow|purple|silver|brown)$/i;

/**
 * The line in a sentence, without its system's word, from its label (../lineLabel.ts › lineLabel): "Green line", "N
 * line", "Sausalito route", "ACE line", "Caltrain". The strip's heading and its chips' names say it.
 */
export function lineInWords(system: SystemId, label: string): string {
  if (system === "caltrain") return label;
  if (system === "ferry") return `${label} route`;
  return COLOUR.test(label) || system === "muni" || !/\bline$/i.test(label) ? `${label} line` : label;
}

/**
 * The line the strip shows after a pick: a train's own line; for a station, the line shown if it stops there, else the
 * first of the station's lines (of a join, its members'); otherwise the line shown, or Caltrain.
 */
export function lineAfterPick(
  m: Pick<DiagramModel, "stations" | "lines" | "joins">,
  shown: string | null,
  pick: { line?: string; station?: string },
  drawn?: ReadonlySet<string>,
): string {
  // Only a line the drawing shows: a pick never brings the strip to a line switched off (WP32).
  const known = (id?: string | null) => Boolean(id && m.lines.some((l) => l.id === id) && (!drawn || drawn.has(id)));
  if (known(pick.line)) return pick.line!;
  if (pick.station) {
    const i = m.stations.findIndex((s) => s.id === pick.station);
    if (i >= 0) {
      const st = m.stations[i]!;
      const members = st.join !== undefined ? (m.joins[st.join] ?? [i]) : [i];
      const lines = members.flatMap((j) => m.stations[j]?.lines ?? []);
      if (shown && lines.includes(shown)) return shown;
      const own = st.lines.find(known) ?? lines.find(known);
      if (own) return own;
    }
  }
  return known(shown) ? shown! : "caltrain";
}

const NONE: ReadonlySet<string> = new Set();
/** The systems in the chooser's order (the key's and the canvas's), Caltrain first. */
export const SYSTEM_ORDER: SystemId[] = ["caltrain", "bart", "vta", "muni", "ferry", "rail"];

/**
 * Every line of a system that is on, but those switched off one by one: what the drawing shows (../lineSwitch.ts ›
 * drawnLines restated over the model's lines, which carry their system: importing it would cut it out of its chunk).
 */
export function drawnFor(m: Pick<DiagramModel, "lines">, on: Partial<Record<SystemId, boolean>>, off: ReadonlySet<string> = NONE): Set<string> {
  return new Set(m.lines.filter((l) => on[l.system] && !off.has(l.id)).map((l) => l.id));
}

/**
 * The line the strip shows and the drawing casts: the one chosen while the drawing shows it; else Caltrain if it is
 * drawn, else the first line drawn in the chooser's order; with nothing drawn, Caltrain. The choice itself is kept, so
 * the line comes back when it is switched on again.
 */
export function shownLineId(m: Pick<DiagramModel, "lines">, chosen: string | null | undefined, drawn: ReadonlySet<string>): string {
  if (chosen && drawn.has(chosen) && m.lines.some((l) => l.id === chosen)) return chosen;
  if (drawn.has("caltrain")) return "caltrain";
  for (const sys of SYSTEM_ORDER) {
    const first = m.lines.find((l) => l.system === sys && drawn.has(l.id));
    if (first) return first.id;
  }
  return "caltrain";
}
