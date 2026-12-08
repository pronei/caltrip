// How a Caltrain train has run lately, in words: the live service's history file (/history/trains), fetched once, the
// first time a train's card or a picked card's block shows, and said for a span of 7 or 30 days. It loads with the
// map's lazy chunk (./chrome.ts); nothing here is in a map page's first script.
import { fetchTrainHistory, type HistorySpan, type TrainHistoryFile } from "@caltrip/data/live/browser";

export type Span = "7" | "30";

/** Fewer days observed than this in a span: no figure, it says so. */
export const FEW_DAYS = 3;

/** Where every figure comes from; a replay's history (the dev server only) says it is illustrative. */
export const HISTORY_SOURCE = "From 511’s predictions as Caltrip recorded them";
export const REPLAY_SOURCE = "From a replayed 511 recording: illustrative";

let pending: Promise<TrainHistoryFile | null> | null = null;

/** The file, fetched once per page (the service caches it an hour); null without a live service or when it fails. */
export function loadHistory(liveUrl: string, acceptReplay: boolean): Promise<TrainHistoryFile | null> {
  pending ??= liveUrl ? fetchTrainHistory({ baseUrl: liveUrl, acceptReplay }) : Promise.resolve(null);
  return pending;
}

/** For tests: forget the fetched file. */
export function resetHistory(): void {
  pending = null;
}

/** A span's words, in the parts the card draws: figures in the mono face, the rest in the sans. */
export type Timeliness =
  | {
      kind: "figures";
      /** "Since Nov 19: " while the 30 days reach back before the record began; else "". */
      lead: string;
      onTime: number;
      /** The days it ran: observed less cancelled. */
      of: number;
      /** ["typically ", "6", " min late"], ["typically on time", "", ""]; null when no lateness is known. */
      typically: [string, string, string] | null;
      /** "Cancelled once in these 7 days". */
      extra?: string;
    }
  | { kind: "few"; extra: string }
  | { kind: "cancelled"; lead: string; extra: string };

const PACIFIC_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** "2026-12-08": the Pacific service day containing `at` (ms). */
export const pacificDate = (at: number): string => PACIFIC_DATE.format(at);

/** "Dec 3" from "2026-12-03". */
export const monthDay = (date: string): string => MONTH_DAY.format(Date.parse(`${date}T00:00:00Z`));

/** Whole days from `a` to `b`, both "YYYY-MM-DD". */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function typically(median: number | null): [string, string, string] | null {
  if (median === null) return null;
  if (median === 0) return ["typically on time", "", ""];
  return median > 0 ? ["typically ", String(median), " min late"] : ["typically ", String(-median), " min early"];
}

/**
 * One train's record over a span, as the card says it. `today` is the Pacific service day ("2026-12-08"). The 30 days
 * say "Since Dec 3" until 30 days have passed since the record began. A train the file doesn't have hasn't been
 * recorded on any day of the span.
 */
export function timeliness(file: TrainHistoryFile, train: string | number, span: Span, today: string): Timeliness {
  const t = file.trains[String(train)];
  const s: HistorySpan = (span === "7" ? t?.d7 : t?.d30) ?? { days: 0, onTime: 0, cancelled: 0, medianLate: null };
  if (s.days < FEW_DAYS) return { kind: "few", extra: s.days ? `Recorded on ${days(s.days)} so far` : "Not recorded yet" };
  const n = Number(span);
  const lead = span === "30" && file.since && daysBetween(file.since, today) < n - 1 ? `Since ${monthDay(file.since)}: ` : "";
  const where = lead ? `since ${monthDay(file.since!)}` : `in these ${n} days`;
  const of = s.days - s.cancelled;
  if (!of) return { kind: "cancelled", lead, extra: `Cancelled on all ${days(s.days)} recorded` };
  return { kind: "figures", lead, onTime: s.onTime, of, typically: typically(s.medianLate), ...(s.cancelled && { extra: `Cancelled ${times(s.cancelled)} ${where}` }) };
}

/** The same in one sentence for a screen reader, with the span said: "Last 7 days: on time 1 of 7 days, typically 6 minutes late." */
export function timelinessSaid(w: Timeliness, span: Span): string {
  const head = `How it has run, last ${span} days: `;
  if (w.kind === "few") return `${head}not enough history yet. ${w.extra}.`;
  if (w.kind === "cancelled") return `${head}${w.lead}${w.extra}.`;
  const typ = w.typically ? `, ${w.typically.join("").replace(/ min /, " minutes ").replace(/\b1 minutes\b/, "1 minute")}` : "";
  return `${head}${w.lead}on time ${w.onTime} of ${days(w.of)}${typ}.${w.extra ? ` ${w.extra}.` : ""}`;
}
