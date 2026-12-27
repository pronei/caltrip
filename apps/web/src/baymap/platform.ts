// Which state a train is in at a station, for the Station view: "Now arriving", "At the platform" or "Now departing",
// from 511's expected times on the page's clock, or 511's position when it says the train is stopped here. A train
// is drawn only while one of the three is true; the timetable alone never puts one at the platform.
import type { Service } from "@caltrip/data";
import type { LiveDeparture } from "@caltrip/data/live/browser";
import { formatClock } from "../map/format";
import { SERVICE_NAME } from "../map/model";

/** A train is "Now arriving" from this many seconds before its expected arrival. */
export const ARRIVING_S = 60;
/** …and "Now departing" for this many seconds after its expected departure. */
export const DEPARTING_S = 30;
/** The other track's next train is outlined only when it is due within this many minutes. */
export const NEXT_WITHIN_MIN = 60;

export type PlatformKind = "arriving" | "at-platform" | "departing";
export interface PlatformTrain {
  train: string;
  service: Service;
  direction: "nb" | "sb";
  kind: PlatformKind;
  /** Epoch ms: 511's expected arrival here (its departure when it gave no arrival). */
  arrivesAt: number;
  /** Epoch ms: 511's expected departure here; never before `arrivesAt`. */
  departsAt: number;
  /** 511's position says the train is stopped here; it stays "At the platform" whatever the times say. */
  byPosition: boolean;
}
export interface NextTrain {
  train: string;
  service: Service;
  direction: "nb" | "sb";
  inMinutes: number;
  /** The time is 511's; false when it is only the timetable's. */
  live: boolean;
}

export const STATE_WORDS: Record<PlatformKind, string> = {
  arriving: "Now arriving",
  "at-platform": "At the platform",
  departing: "Now departing",
};

const parse = (s: string | undefined): number | undefined => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : undefined;
};

/** 511's arrival and departure for a departure, or null when it has no time of 511's. */
function liveTimes(d: LiveDeparture): { arrive: number; depart: number } | null {
  if (d.provenance === "schedule" || d.status === "cancelled") return null;
  const expected = parse(d.expectedAt);
  const depart = parse(d.leavesAt) ?? expected;
  const arrive = parse(d.arrivesAt) ?? expected ?? depart;
  if (arrive === undefined || depart === undefined) return null;
  // A departure 511 puts before its arrival leaves no time at the platform, never a negative one.
  return { arrive, depart: Math.max(arrive, depart) };
}

/**
 * Minutes until a train leaves here, by 511's expected departure, or the timetable's where it has none: the one figure
 * the plan's outline and the departures list both show. A train still to leave is never "in 0 min". Undefined with
 * neither time.
 */
export function minutesAway(d: LiveDeparture, now: number): number | undefined {
  const at = liveTimes(d)?.depart ?? parse(d.scheduledAt);
  if (at === undefined) return undefined;
  const m = (at - now) / 60_000;
  return m > 0 ? Math.max(1, Math.round(m)) : Math.round(m);
}

function kindAt(arrive: number, depart: number, now: number, origin: boolean): PlatformKind | null {
  // Where the train's run starts it doesn't arrive: it stands (by its position alone) and then departs.
  if (origin) return now >= depart && now < depart + DEPARTING_S * 1000 ? "departing" : null;
  if (now >= arrive - ARRIVING_S * 1000 && now < arrive) return "arriving";
  if (now >= arrive && now < depart) return "at-platform";
  if (now >= depart && now < depart + DEPARTING_S * 1000) return "departing";
  return null;
}

/**
 * The trains to draw now: at most one per direction, the earlier first. `standing` is the trains 511's position says
 * are stopped at this station; `originating` the trains whose run starts here. `stale` views give none.
 */
export function platformTrains(departures: LiveDeparture[], now: number, standing: ReadonlySet<string>, stale: boolean, originating: ReadonlySet<string> = new Set()): PlatformTrain[] {
  if (stale) return [];
  const all = departures.flatMap((d): PlatformTrain[] => {
    if (d.status === "cancelled") return [];
    const train = String(d.train);
    const byPosition = standing.has(train);
    // A train standing here by its position stays drawn even once 511 has stopped predicting the stop.
    const at = parse(d.expectedAt) ?? parse(d.scheduledAt) ?? now;
    const times = liveTimes(d) ?? (byPosition ? { arrive: at, depart: at } : null);
    if (!times) return [];
    const kind = byPosition ? "at-platform" : kindAt(times.arrive, times.depart, now, originating.has(train));
    if (!kind) return [];
    return [{ train, service: d.service, direction: d.direction, kind, arrivesAt: times.arrive, departsAt: times.depart, byPosition }];
  });
  // A train the position puts here is the one on the track; otherwise the one that arrives first.
  all.sort((a, b) => Number(b.byPosition) - Number(a.byPosition) || a.arrivesAt - b.arrivesAt);
  const out: PlatformTrain[] = [];
  for (const t of all) if (!out.some((o) => o.direction === t.direction)) out.push(t);
  return out.sort((a, b) => a.arrivesAt - b.arrivesAt);
}

/** For each direction with no train in a state: its next departure within NEXT_WITHIN_MIN, live or scheduled. */
export function nextTrains(departures: LiveDeparture[], now: number, drawn: PlatformTrain[]): NextTrain[] {
  const out: NextTrain[] = [];
  for (const direction of ["nb", "sb"] as const) {
    if (drawn.some((t) => t.direction === direction)) continue;
    let best: { d: LiveDeparture; at: number; live: boolean } | null = null;
    for (const d of departures) {
      if (d.direction !== direction || d.status === "cancelled" || d.status === "departed") continue;
      const times = liveTimes(d);
      const at = times ? times.arrive : parse(d.scheduledAt);
      if (at === undefined || at <= now || at > now + NEXT_WITHIN_MIN * 60_000) continue;
      if (!best || at < best.at) best = { d, at, live: times !== null };
    }
    if (best) out.push({ train: String(best.d.train), service: best.d.service, direction, inMinutes: minutesAway(best.d, now) ?? 1, live: best.live });
  }
  return out.sort((a, b) => a.inMinutes - b.inMinutes);
}

const pacificHHMM = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);

/** "Now arriving · Express 522 · southbound platform" | "At the platform · Express 522 · boards now, leaves 6:39 PM" | "Now departing · Express 522 · next stop Mountain View" */
export function bannerText(t: PlatformTrain, o: { platform: string; nextStop?: string; now?: number }): string {
  const head = `${STATE_WORDS[t.kind]} · ${SERVICE_NAME[t.service]} ${t.train}`;
  switch (t.kind) {
    case "arriving":
      return `${head} · ${o.platform}`;
    case "at-platform":
      // Held by its position past 511's departure time: don't promise a time already gone.
      return o.now !== undefined && t.departsAt <= o.now ? `${head} · boards now` : `${head} · boards now, leaves ${formatClock(pacificHHMM(t.departsAt))}`;
    case "departing":
      return o.nextStop ? `${head} · next stop ${o.nextStop}` : head;
  }
}

/** The status word for a row of the departures list, or null when the train is in none of the three states. */
export function rowStatus(train: string | number, drawn: PlatformTrain[]): string | null {
  const t = drawn.find((d) => d.train === String(train));
  return t ? STATE_WORDS[t.kind] : null;
}
