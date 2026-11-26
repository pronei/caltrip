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
import type { LiveState, LiveStatus, LiveSubscription, LiveView, ResolvedTopic } from "@caltrip/data/live/browser";
import { onMinute } from "@caltrip/ui";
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
    import("./live-client").then(({ subscribe }) => {
      if (!entry.refs) return;
      const sub = subscribe(topic, {
        baseUrl: LIVE_URL,
        // Not the fixture: this device's own last copy, always stale.
        fallback: (_t: ResolvedTopic) => {
          const c = readCopy(topic);
          entry.cachedAt = c?.savedAt ?? null;
          entry.cachedOffset = c?.offsetMs ?? null;
          return c ? { ...c.view, stale: true } : undefined;
        },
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
    });
    e = entry;
  }
  e.refs++;
  return e;
}

function release(topic: string, e: Entry) {
  if (--e.refs > 0) return;
  e.sub?.close();
  entries.delete(topic);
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
 * The clock, after hydration (null before it, so the server HTML never bakes in a moment), ticking every 15 s.
 * With a replay connected it follows the replay's virtual clock, so countdowns match the recording. On the rider's
 * own clock it also ticks on the shared wall-clock minute (`onMinute`). What lands on that tick depends on how a
 * figure counts: the Now hero's "Leaves in" (a minute index) and the Timetable's now line change on it; board and
 * desk countdowns round the time left to the nearest minute (WP4's convention, `lib/board.ts`), so they change at
 * the half minute, on the next 15 s tick, every row of one island in the same commit.
 */
export function useNow(live?: Pick<Live, "offsetMs"> | null, everyMs = 15_000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  const offset = live?.offsetMs ?? 0;
  useEffect(() => {
    const tick = () => setNow(new Date(Date.now() + offset));
    tick();
    const id = setInterval(tick, everyMs);
    const off = offset || SCENARIO ? undefined : onMinute(tick);
    return () => { clearInterval(id); off?.(); };
  }, [offset, everyMs]);
  return now;
}

/** Seconds since the view's feed was published, at `now`. */
export const ageSeconds = (live: Live | null, now: Date | null): number | null =>
  live?.asOf != null && now ? Math.max(0, Math.round((now.getTime() - live.asOf) / 1000)) : null;
