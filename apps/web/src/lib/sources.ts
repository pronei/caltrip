/**
 * What the live label and its card say on each screen (kit `Sources` and `SourcesCard`): one row for each source behind
 * that screen, each with the age its own payload gives, then the timetable. Nothing here is a claim the page can't back:
 * a source whose age isn't in the payload has no row. Loaded after hydration with the card (`islands/SourcesLive.tsx`).
 */
import type { AlertsView, NetworkView, StationView, TripView, VehiclesView } from "@caltrip/data/live/browser";
import { SYSTEM_NAME, SYSTEMS, type SystemId } from "@caltrip/data/network";
import type { LiveState, SourceRow } from "@caltrip/ui";
import type { SystemsOn } from "../baymap/systems";
import { SET_ASIDE_MINUTES } from "./heard";
import type { Live } from "./live";
import { TIMETABLE_FEED } from "./timetable-feed";

/** The screen (or the part of one) a label sits on, with the live views behind it. */
export type SourcesOf =
  /** The Now hero (`alerts`: the line's, which its status strip reads), the desk board beside it, and a station's board. */
  | { of: "hero"; live: Live<StationView> | null; alerts: Live<AlertsView> | null; used: boolean }
  | { of: "now" | "board"; live: Live<StationView> | null; used: boolean }
  /** `train`: the open row whose place comes from its own trip view. */
  | { of: "plan"; live: Live<StationView | TripView> | null; used: boolean; train?: { number: number; trip: Live<TripView> } | null }
  /** `failed`: the calendar code didn't load, so the page can't tell which run 511 is talking about. */
  | { of: "ride"; live: Live<TripView> | null; used: boolean; failed?: boolean }
  | { of: "line"; live: Live<VehiclesView> | null; used: boolean }
  | { of: "alerts"; live: Live<AlertsView> | null }
  /** `setAside`: the view is too old to draw (#234). With a service older than the network view, `live` is the vehicles view. */
  | { of: "map"; live: Live<NetworkView | VehiclesView> | null; systems: SystemsOn; setAside: boolean };

export interface SourcesSaid {
  state: LiveState;
  ageSeconds: number | null;
  late?: string;
  word?: string;
  /** Over the rows, when it is true of all of them. */
  top?: string;
  rows: SourceRow[];
}

/** One live source: `asOf` null when nothing has arrived from it. */
interface Feed {
  what: string;
  who: string;
  asOf: number | null;
  stale: boolean;
  cached: boolean;
  /** As it reads before "late" in the label: "alerts", "VTA". */
  name: string;
  /** Its sentence when it is late, given the clock time of its copy, and when it is silent. */
  late: (at: string) => string;
  silent: string;
  /** How often it is asked, in seconds; said only past a minute, where a normal age looks old. */
  every?: number;
}

const TZ = "America/Los_Angeles";
const DAY_MS = 86_400_000;
const inZone = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...options });
const CLOCK = inZone({ hour: "numeric", minute: "2-digit", second: "2-digit" });
const MINUTE = inZone({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const DATE = inZone({ month: "short", day: "numeric" });
const END = inZone({ month: "short", day: "numeric", year: "numeric" });

/** "5:57:12 PM", or with its date once it could be read as today's: "Nov 27, 5:57 PM". */
const clockTime = (ms: number, now: number) => (now - ms < DAY_MS / 2 ? CLOCK : MINUTE).format(ms).replace(/\s/g, " ");
const unit = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Minutes to the half, as the budget gives them: 150 s is "2½ min". */
const every = (seconds: number) => {
  const half = Math.round(seconds / 30);
  return `checked every ${half > 1 ? half >> 1 : ""}${half % 2 ? "½" : ""} min`;
};

const NOT_CURRENT = "Late: these delays are from";
const SILENT = "No live data right now. Showing the timetable until 511 answers.";
const BY_TIMETABLE = "Late: placed by the timetable until 511 reports again.";

/**
 * The alerts are polled every 5 min while the service has three keys or more, and less often with fewer; no payload says
 * which, so the interval is said only while the copy's age fits it (5 min and the service's 90 s of grace).
 */
const ALERTS_EVERY = 300;
const alertsEvery = (asOf: number | null, stale: boolean, now: number) => (stale || asOf === null || now - asOf <= (ALERTS_EVERY + 90) * 1000 ? ALERTS_EVERY : undefined);

const own = (live: Live | null) => ({ asOf: live?.asOf ?? null, stale: Boolean(live?.stale), cached: Boolean(live?.cached) });

function alertsFeed(f: Pick<Feed, "asOf" | "stale" | "cached">, now: number): Feed {
  return {
    ...f, what: "Alerts", who: "From 511", name: "alerts", every: alertsEvery(f.asOf, f.stale, now),
    late: () => "Late: there may be newer alerts than these.",
    silent: "No alerts from 511 right now, so none are shown.",
  };
}

/** The alerts inside a station or trip view, by their own age (#158); no row when a service older than that field sent none. */
function alertsIn(live: Live<StationView | TripView> | null, now: number): Feed[] {
  const v = live?.view;
  if (v && v.alertsAsOf === undefined) return [];
  return [alertsFeed({ asOf: v?.alertsAsOf ? Date.parse(v.alertsAsOf) : null, stale: v?.alertsStale === true || (live !== null && live.status !== "live"), cached: Boolean(live?.cached) }, now)];
}

function delays(live: Live | null, train = false): Feed {
  return {
    ...own(live), name: "delays", who: "From 511", silent: SILENT,
    what: train ? "This train’s delay" : "Delays and expected times",
    late: (at) => (train ? `Late: this delay is from ${at} and may have changed.` : `${NOT_CURRENT} ${at} and may have changed.`),
  };
}

/** Where 511 places one train, by the position's own time. The trip view doesn't judge it, so it is late past the age at which the map stops using one. */
function place(live: Live<TripView> | null, what: string, now: number): Feed {
  const p = live?.view?.position;
  const asOf = p && p.provenance !== "schedule" ? Date.parse(p.asOf) : null;
  return {
    what, asOf, name: "position", cached: Boolean(live?.cached),
    who: p?.estimated ? "Estimated from 511’s stop times" : "Reported by Caltrain, from 511",
    stale: Boolean(live?.stale) || (asOf !== null && now - asOf > SET_ASIDE_MINUTES * 60_000),
    late: (at) => `Late: this position is from ${at}.`,
    silent: "No position from 511 right now, so the timetable places it.",
  };
}

const SHORT: Partial<Record<SystemId, string>> = { vta: "VTA", muni: "Muni", ferry: "ferries", rail: "rail", sacrt: "SacRT" };

function systemFeeds(s: Extract<SourcesOf, { of: "map" }>): Feed[] {
  const v = s.live?.view;
  const rows = v && "systems" in v ? v.systems : null;
  return SYSTEMS.filter((id) => s.systems[id]).flatMap((id): Feed[] => {
    const r = rows?.find((x) => x.system === id);
    // Before anything has answered, only Caltrain's source is known without a row: 511's.
    if (!r && id !== "caltrain") return [];
    const by = r?.feed === "bart" ? "BART" : "511";
    const caltrain = id === "caltrain";
    return [{
      what: SYSTEM_NAME[id],
      name: SHORT[id] ?? SYSTEM_NAME[id],
      who: !r || r.positions === "reported" ? "Positions from 511" : r.positions === "estimated" ? `Estimated from ${by}’s stop times` : "From 511",
      asOf: r ? (r.asOf ? Date.parse(r.asOf) : null) : (s.live?.asOf ?? null),
      // A lost connection makes every row late, whatever each last said of itself.
      stale: (r ? r.stale : Boolean(s.live?.stale)) || s.setAside || (s.live !== null && s.live.status !== "live"),
      cached: Boolean(s.live?.cached),
      every: r?.everySeconds,
      late: () => (caltrain ? BY_TIMETABLE : `Late: these trains aren’t drawn until ${by} reports again.`),
      silent: caltrain ? "No live data right now, so the timetable places these trains." : "No live data right now, so none are drawn.",
    }];
  });
}

function feedsOf(s: SourcesOf, now: number): Feed[] {
  switch (s.of) {
    case "hero": return [delays(s.live), alertsFeed(own(s.alerts), now)];
    case "now": return [delays(s.live)];
    case "board": return [delays(s.live), ...alertsIn(s.live, now)];
    case "plan": return [delays(s.live), ...(s.train?.trip.view?.position ? [place(s.train.trip, `Where the ${s.train.number} is`, now)] : []), ...alertsIn(s.live, now)];
    case "ride": return [delays(s.live, true), place(s.live, "Where this train is", now), ...alertsIn(s.live, now)];
    case "line": return [{ ...own(s.live), what: "Where the trains are", who: "Reported by Caltrain, from 511", name: "positions", late: () => BY_TIMETABLE, silent: SILENT }];
    case "alerts": return [alertsFeed(own(s.live), now)];
    case "map": return systemFeeds(s);
  }
}

/** Fresh, but with nothing about what is on this screen. */
const UNUSED: Partial<Record<SourcesOf["of"], string>> = {
  ride: "Nothing about this train right now, so its times are the timetable’s.",
  line: "No positions right now, so the timetable places every train.",
};
const FAILED = "Part of this page didn’t load, so its times are the timetable’s.";
const UNUSED_TIMES = "Nothing about these trains right now, so their times are the timetable’s.";

function timetableRow(): SourceRow {
  const end = Date.parse(`${TIMETABLE_FEED.end.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")}T12:00:00-08:00`);
  return {
    state: "timetable", ground: true, what: "Scheduled times",
    who: `Caltrain’s timetable, from 511. Good through ${END.format(end)}.`,
    when: DATE.format(Date.parse(TIMETABLE_FEED.fetchedAt)), at: `v${TIMETABLE_FEED.version}`,
  };
}

/** The label's state and words, and the card's rows, at `now` (the service's clock, epoch ms). */
export function sourcesFor(s: SourcesOf, now: number, page: { service: boolean; scenario: boolean; online: boolean }): SourcesSaid {
  const ground = s.of === "alerts" ? [] : [timetableRow()];
  if (page.scenario) {
    return { state: "illustrative", ageSeconds: null, top: "The live values here are made up for a demonstration, not trains running now.", rows: ground };
  }
  if (!page.service) return { state: "timetable", ageSeconds: null, top: "This site runs on the timetable alone, without 511’s live feeds.", rows: ground };

  const feeds = feedsOf(s, now);
  const replay = s.live?.source === "replay";
  const used = !("used" in s) || s.used;
  const unused = s.of === "ride" && s.failed ? FAILED : (UNUSED[s.of] ?? UNUSED_TIMES);
  const drawn = s.of !== "map" && s.of !== "line";
  // The live service itself has said nothing: every row is "Nothing yet", and one sentence over them says why.
  const unheard = !s.live?.view;
  const kept = Boolean(s.live?.cached);
  const rows = feeds.map((f, i): SourceRow => {
    const who = replay ? "A 511 recording" : f.every && f.every > 60 ? `${f.who}, ${every(f.every)}` : f.who;
    if (f.asOf === null) return { state: "timetable", what: f.what, who, when: "Nothing yet", note: unheard ? undefined : f.silent };
    const age = Math.max(0, Math.round((now - f.asOf) / 1000)), m = Math.round(age / 60);
    const at = clockTime(f.asOf, now);
    const state: LiveState = replay ? "illustrative" : f.cached ? "offline" : f.stale ? "stale" : "live";
    return {
      state, what: f.what, who, at,
      when: age < 60 ? `${age} s ago` : `${m} min ago`,
      whenSpoken: `${age < 60 ? unit(age, "second") : unit(m, "minute")} ago`,
      note: i === 0 && !used ? unused : state === "stale" ? f.late(at) : undefined,
    };
  });

  const main = feeds[0];
  const late = feeds.slice(1).filter((f) => f.asOf !== null && (f.stale || f.cached));
  const state: LiveState = !main || main.asOf === null || !used ? "timetable"
    : replay ? "illustrative"
    : main.cached ? "offline"
    : main.stale ? "stale"
    : late.length ? "partly"
    : "live";
  const lost = page.online ? "Caltrip’s live service can’t be reached." : "You’re offline.";
  const top = replay ? "A recording played back on its own clock, not trains running now."
    : kept ? `${lost} ${drawn ? "This is the last copy this device kept; it isn’t current." : "The timetable places these trains; the rows say when each source was last heard."}`
    : unheard ? `Caltrip’s live service hasn’t answered. ${drawn ? "Every time here is the timetable’s." : "The timetable places these trains."}`
    : undefined;
  return {
    state,
    ageSeconds: main?.asOf == null ? null : Math.max(0, Math.round((now - main.asOf) / 1000)),
    late: late.length > 1 ? `${late.length} sources` : late[0]?.name,
    // "Offline" is the device's; when only the service is out of reach, the label says what the page is showing.
    word: state === "offline" && page.online ? "Last copy" : undefined,
    top,
    rows: [...rows, ...ground],
  };
}

