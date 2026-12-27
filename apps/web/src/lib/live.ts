/**
 * Live data in islands: one `services/live` stream per topic per page, shared by every island that asks, opened
 * after hydration (the client is a lazy import, so it isn't in a page's first script). Islands read it with
 * `useLive(topic)` and the clock with `useNow(live)`.
 *
 * The last live copy of each topic is kept on the device. When the service can't be reached (offline, or down) that
 * copy is shown, always stale and with its age, never as current. Views from a replay are dropped unless the dev
 * server is running (`ACCEPT_REPLAY`).
 */
import { useEffect, useReducer, useState } from "react";
import type { LiveState, LiveStatus, LiveSubscription, LiveView } from "@caltrip/data/live/browser";
import { onMinute } from "@caltrip/ui";
import { SET_ASIDE_MINUTES, type Heard } from "./heard";
import { ACCEPT_REPLAY, LIVE_URL, SCENARIO } from "./mode";

export interface Live<V extends LiveView = LiveView> {
  /** The service's view, or this device's last copy of it (`cached`); null when there is nothing honest to show. */
  view: V | null;
  /** Not current: the service says a feed is late, the connection is lost, or this is the device's old copy. */
  stale: boolean;
  /** When the feed behind the view was published (epoch ms), for "updated 40 s ago". */
  asOf: number | null;
  source: "511" | "replay" | null;
  status: LiveStatus;
  /** Add to Date.now() for the service's clock: a replay's virtual evening; 0 with 511. */
  offsetMs: number;
  /** The service's clock minus this device's from its last heartbeat, with 511 too (a device whose clock is wrong); null before one. */
  clockOffsetMs: number | null;
  /** The view is this device's last copy, shown because the service can't be reached. */
  cached: boolean;
}

const KEY = "caltrip.live.";
/** A copy older than this isn't worth showing, even labelled stale. */
const KEEP_MS = 6 * 3_600_000;

type Entry = { state: LiveState | null; sub?: LiveSubscription; refs: number; listeners: Set<() => void>; cachedAt: number | null; cachedOffset: number | null };
const entries = new Map<string, Entry>();

type Copy = { view: LiveView; savedAt: number; offsetMs?: number | null };
function readCopy(topic: string): Copy | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY + topic) ?? "null") as Copy | null;
    return c && Date.now() - c.savedAt < KEEP_MS ? c : null;
  } catch {
    return null;
  }
}
function saveCopy(topic: string, view: LiveView, offsetMs: number | null) {
  try {
    // A replay's copy keeps its clock offset, so it lines up with the recording when shown again.
    localStorage.setItem(KEY + topic, JSON.stringify({ view, savedAt: Date.now(), offsetMs: view.source === "replay" ? offsetMs : null }));
    // The OfflineBanner's "last live times 6:12 PM".
    if (view.asOf) localStorage.setItem("caltrip.lastLive", view.asOf);
  } catch {
    /* storage full or blocked: nothing kept, nothing shown later */
  }
}

function acquire(topic: string): Entry {
  let e = entries.get(topic);
  if (!e) {
    const entry: Entry = { state: null, refs: 0, listeners: new Set(), cachedAt: null, cachedOffset: null };
    entries.set(topic, entry);
    // Not the fixture: this device's own last copy, always stale.
    const lastCopy = (): LiveView | undefined => {
      const c = readCopy(topic);
      entry.cachedAt = c?.savedAt ?? null;
      entry.cachedOffset = c?.offsetMs ?? null;
      return c ? { ...c.view, stale: true } : undefined;
    };
    import("./live-client").then(({ subscribe }) => {
      if (!entry.refs) return;
      const sub = subscribe(topic, {
        baseUrl: LIVE_URL,
        fallback: lastCopy,
      });
      entry.sub = sub;
      const update = () => {
        const s = sub.getSnapshot();
        entry.state = s;
        if (s.status === "live" && s.view && (s.source === "511" || ACCEPT_REPLAY)) saveCopy(topic, s.view, s.clockOffsetMs);
        for (const l of [...entry.listeners]) l();
      };
      sub.listen(update);
      update();
    }, () => {
      // The client's chunk couldn't load (offline, or a deploy replaced the file): the same state as a service that
      // can't be reached. The entry is forgotten, so the next island to ask for the topic tries the import again.
      if (entries.get(topic) === entry) entries.delete(topic);
      const view = lastCopy() ?? null;
      entry.state = { status: "fallback", view, asOf: view?.asOf ?? null, stale: true, source: view?.source ?? null, lastEventId: null, clockOffsetMs: null };
      for (const l of [...entry.listeners]) l();
    });
    e = entry;
  }
  e.refs++;
  return e;
}

function release(topic: string, e: Entry) {
  if (--e.refs > 0) return;
  e.sub?.close();
  // Not a newer entry's place: one whose client couldn't load has already left the map.
  if (entries.get(topic) === e) entries.delete(topic);
}

function read<V extends LiveView>(e: Entry | null): Live<V> | null {
  const s = e?.state;
  if (!s) return null;
  const accepted = s.view && (s.view.source === "511" || (ACCEPT_REPLAY && s.view.source === "replay"));
  const view = accepted ? (s.view as V) : null;
  const cached = s.status === "fallback" || s.status === "not-found" ? Boolean(view) : false;
  const source = view ? (view.source as "511" | "replay") : null;
  return {
    view,
    stale: !view || s.stale || cached,
    asOf: view?.asOf ? Date.parse(view.asOf) : null,
    source,
    status: s.status,
    offsetMs: source === "replay" ? (s.clockOffsetMs ?? (cached ? e!.cachedOffset : null) ?? 0) : 0,
    clockOffsetMs: cached ? null : s.clockOffsetMs,
    cached,
  };
}

/** The live view of a station id, a train number or "vehicles", after hydration; null before it, or with no live layer. */
export function useLive<V extends LiveView = LiveView>(topic: string | number | null): Live<V> | null {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!LIVE_URL || topic == null) return;
    const key = String(topic);
    const e = acquire(key);
    e.listeners.add(bump);
    setEntry(e);
    return () => {
      e.listeners.delete(bump);
      release(key, e);
      setEntry(null);
    };
  }, [topic]);
  return read<V>(entry);
}

/**
 * The service's clock as an offset to add to the device's (ms), to the second so a heartbeat's latency doesn't move
 * it: the heartbeat's measure with 511 too (a phone whose clock is wrong, #196), a replay's virtual evening, or 0
 * (the device's) before the first heartbeat, with no service, or from the device's own old copy. The map's page
 * clock is the same rule (`baymap/network.ts` › `pageOffsetMs`).
 */
export function nowOffsetMs(live: Partial<Pick<Live, "offsetMs" | "clockOffsetMs">> | null | undefined): number {
  const ms = live?.clockOffsetMs ?? live?.offsetMs ?? 0;
  return Math.round(ms / 1000) * 1000 || 0;
}

/**
 * The clock, after hydration (null before it, so the server HTML never bakes in a moment), ticking every 15 s. It is
 * the service's clock (`nowOffsetMs`): a replay's virtual evening, or with 511 the device's corrected by the
 * heartbeat, so a phone five minutes fast still counts down from the right moment. It also ticks on the minute: the
 * shared wall-clock minute (`onMinute`) on the device's own clock, or its own timer on the service's minute when the
 * two differ. What lands on that tick depends on how a figure counts: the Now hero's "Leaves in" (a minute index) and
 * the Timetable's now line change on it; board and desk countdowns round the time left to the nearest minute (WP4's
 * convention, `lib/board.ts`), so they change at the half minute, on the next 15 s tick, every row of one island in
 * the same commit.
 */
export function useNow(live?: Partial<Pick<Live, "offsetMs" | "clockOffsetMs">> | null, everyMs = 15_000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  const offset = nowOffsetMs(live);
  useEffect(() => {
    const tick = () => setNow(new Date(Date.now() + offset));
    tick();
    const id = setInterval(tick, everyMs);
    if (SCENARIO) return () => clearInterval(id);
    if (!offset) {
      const off = onMinute(tick);
      return () => { clearInterval(id); off(); };
    }
    // The service's minute: the first at its next boundary, then every minute.
    let minute: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      minute = setTimeout(() => { tick(); arm(); }, 60_000 - ((((Date.now() + offset) % 60_000) + 60_000) % 60_000) || 60_000);
    };
    arm();
    return () => { clearInterval(id); clearTimeout(minute); };
  }, [offset, everyMs]);
  return now;
}

/** Seconds since the view's feed was published, at `now`. */
export const ageSeconds = (live: Live | null, now: Date | null): number | null =>
  live?.asOf != null && now ? Math.max(0, Math.round((now.getTime() - live.asOf) / 1000)) : null;

/**
 * The view is more than `SET_ASIDE_MINUTES` behind the page's clock (`now`, ms; null before hydration): too old to
 * draw as now (#234). A view that doesn't say when it was published is never judged by age.
 */
export const tooOld = (live: Pick<Live, "asOf"> | null | undefined, now: number | null | undefined): boolean =>
  live?.asOf != null && now != null && now - live.asOf > SET_ASIDE_MINUTES * 60_000;

/**
 * What the page has heard on a stream (`lib/heard.ts`): before hydration and while connecting, `waiting`; a view of
 * the service's own, `answered` or `stale`, or `old` once it is more than `SET_ASIDE_MINUTES` behind the page's clock
 * (`now`, ms, when the caller sets such views aside); the service says the topic doesn't exist, `none`; otherwise it
 * hasn't answered, `unheard` (this device's copy included). Without a live service on the page, always `none`.
 */
export function heardFrom(live: Live | null, o: { now?: number | null; service?: boolean } = {}): Heard {
  if (!(o.service ?? Boolean(LIVE_URL))) return "none";
  if (!live || live.status === "connecting") return "waiting";
  if (live.view && !live.cached) return tooOld(live, o.now) ? "old" : live.stale ? "stale" : "answered";
  return live.status === "not-found" ? "none" : "unheard";
}
