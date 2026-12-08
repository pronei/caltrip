/**
 * How each Caltrain train has run lately: the live service's `GET /history/trains` (services/live/internal/history).
 * For each train, over the last 7 and 30 service days (Pacific, today included), the days the service saw it run to
 * its last stop or saw it cancelled, how many of those it was on time, how many it was cancelled, and the median
 * minutes late at its last stop. From 511's predictions as the service recorded them; Caltrain only.
 */

/** One train over one span. */
export interface HistorySpan {
  /** Days observed (finished or cancelled), not the days in the span. */
  days: number;
  /** Days it reached its last stop under `onTimeUnderMinutes` late. */
  onTime: number;
  cancelled: number;
  /** Median minutes late at the last stop over the days it ran (negative: early); null when it ran on none. */
  medianLate: number | null;
}

export interface TrainHistory {
  d7: HistorySpan;
  d30: HistorySpan;
}

export interface TrainHistoryFile {
  asOf: string;
  /** "511", or "replay" when the service replays recordings (illustrative). */
  source: "511" | "replay";
  /** The first service day recorded (YYYY-MM-DD); null before any. */
  since: string | null;
  /** On time: less than this many minutes late at the last stop (Caltrain's own definition). */
  onTimeUnderMinutes: number;
  /** By train number. A train with no entry hasn't been recorded. */
  trains: Record<string, TrainHistory>;
}

function isSpan(v: unknown): v is HistorySpan {
  const s = v as HistorySpan;
  return !!s && typeof s.days === "number" && typeof s.onTime === "number" && typeof s.cancelled === "number" && (s.medianLate === null || typeof s.medianLate === "number");
}

/** The file as the service sent it, or null when it isn't one. Trains whose figures don't read are left out. */
export function parseTrainHistory(v: unknown): TrainHistoryFile | null {
  const f = v as TrainHistoryFile;
  if (!f || typeof f !== "object" || (f.source !== "511" && f.source !== "replay") || typeof f.onTimeUnderMinutes !== "number" || !f.trains || typeof f.trains !== "object") return null;
  const trains: Record<string, TrainHistory> = {};
  for (const [n, t] of Object.entries(f.trains)) if (t && isSpan(t.d7) && isSpan(t.d30)) trains[n] = { d7: t.d7, d30: t.d30 };
  return { asOf: String(f.asOf), source: f.source, since: typeof f.since === "string" ? f.since : null, onTimeUnderMinutes: f.onTimeUnderMinutes, trains };
}

/**
 * `GET /history/trains`, or null when the service can't be reached, answers otherwise, or (unless `acceptReplay`)
 * serves a replay's illustrative history.
 */
export async function fetchTrainHistory(options: { baseUrl: string; acceptReplay?: boolean; fetch?: typeof fetch }): Promise<TrainHistoryFile | null> {
  const base = options.baseUrl.replace(/\/+$/, "");
  try {
    const res = await (options.fetch ?? fetch)(`${base}/history/trains`, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const f = parseTrainHistory(await res.json());
    return f && (f.source === "511" || options.acceptReplay) ? f : null;
  } catch {
    return null;
  }
}
