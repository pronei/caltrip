/**
 * Browser entry: "@caltrip/data/live/browser". Follows one `services/live`
 * stream over EventSource and keeps the current view, with or without a 511
 * key and with or without the service running. No Node imports, no schedule.
 *
 *   const live = subscribe("san-jose-diridon", { baseUrl: import.meta.env.PUBLIC_LIVE_URL });
 *   const state = useSyncExternalStore(live.listen, live.getSnapshot);
 *
 * Reconnects resume with Last-Event-ID, so a dropped connection gets exactly
 * the events it missed. Once the service has answered, a lost connection keeps
 * its last view and marks it stale. The service sends a `heartbeat` every 15 s;
 * when nothing at all has arrived for 45 s (a hung process behind an open
 * connection) the view is marked stale and the stream reopened. A topic the
 * service says doesn't exist (`not-found`) is given up on, not retried.
 *
 * Until the service has answered (or when it can't be reached) there is no
 * view, unless `fallback` supplies one: `fallback: await loadFixtureView()`
 * shows the fixture scenario, labelled `source: "fixture"` and stale. The
 * default is none, so a production page never shows illustrative values by
 * accident, and the scenario is a lazy chunk that only a page asking for it
 * loads (a static import would keep it in every bundle: its module runs code).
 */
import {
  applyFreshness,
  applyPatch,
  normalizeView,
  resolveTopic,
  topicPath,
  type LiveView,
  type AlertsView,
  type ConnectionsView,
  type NetworkView,
  type ResolvedTopic,
  type StationView,
  type Topic,
  type TripView,
  type VehiclesView,
} from "./views.ts";

export * from "./views.ts";
// The history file (/history/trains) has its own entry, "@caltrip/data/live/history", so a page that only follows streams
// doesn't carry it: the map fetches it from its lazy chunk.
export type { HistorySpan, TrainHistory, TrainHistoryFile } from "./history.ts";

/** The fixture scenario as a `fallback` (development and the labelled scenario only), loaded on demand. */
export async function loadFixtureView(): Promise<(topic: ResolvedTopic) => LiveView | undefined> {
  return (await import("./fallback.ts")).fixtureView;
}

export const DEFAULT_LIVE_URL = "http://localhost:8787";

/**
 * - `connecting`: nothing heard yet.
 * - `live`: following the service.
 * - `reconnecting`: had the service, lost it; `view` is the last one, `stale` is true.
 * - `fallback`: the service hasn't answered; `view` is the `fallback` option's (null by default).
 * - `not-found`: the service says the topic doesn't exist; no more retries.
 * - `closed`: `close()` was called.
 */
export type LiveStatus = "connecting" | "live" | "reconnecting" | "fallback" | "not-found" | "closed";

export interface LiveState<V extends LiveView = LiveView> {
  status: LiveStatus;
  view: V | null;
  /** From the view's header; `null` before anything arrived. */
  asOf: string | null;
  /** The service says a feed is old or rejected, or the connection is lost, or this is the fixture. */
  stale: boolean;
  source: V["source"] | null;
  /** The id of the last event applied; reconnects resume from it. */
  lastEventId: string | null;
  /**
   * The service's clock minus this device's, in ms, from its last heartbeat; `null` before one arrived. A replay
   * runs on a virtual clock (a recorded evening), so a page lines its countdowns up with it; with 511 it is the
   * device's clock error.
   */
  clockOffsetMs: number | null;
}

export interface LiveSubscription<V extends LiveView = LiveView> {
  readonly topic: ResolvedTopic;
  /** The current state. The same object until something changes. */
  getSnapshot(): LiveState<V>;
  /** Call `listener` on every change; returns the unsubscribe. Shaped for `useSyncExternalStore`. */
  listen(listener: () => void): () => void;
  close(): void;
}

/** The parts of EventSource the client uses. */
export interface EventSourceLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  addEventListener(type: string, listener: (ev: { data: string; lastEventId: string }) => void): void;
  close(): void;
}
export type EventSourceCtor = new (url: string) => EventSourceLike;

export interface SubscribeOptions<V extends LiveView = LiveView> {
  /** Where `services/live` runs. Default http://localhost:8787 (`pnpm live:dev`). */
  baseUrl?: string;
  /** Defaults to `globalThis.EventSource`. Without one (`null`, or SSR) the client goes straight to the fallback. */
  EventSource?: EventSourceCtor | null;
  /** Show the fallback if no snapshot arrives within this long. Default 3000 ms. */
  fallbackAfterMs?: number;
  /** The view to show when the service can't be reached: `await loadFixtureView()` for the fixture scenario. Default none. */
  fallback?: false | ((topic: ResolvedTopic) => LiveView | undefined);
  /** Mark the view stale and reopen the stream when nothing (not even a heartbeat) arrives for this long. Default 45 000 ms. */
  silenceMs?: number;
  /** For the probe after the browser gives up on a stream (was it a 404?). Defaults to `globalThis.fetch`. */
  fetch?: typeof fetch;
  /** A first-paint view from `fetchNow` and its id, to go live without a gap. */
  initial?: { view: V; lastEventId: string };
  /** Delay before reopening a stream the browser gave up on (404, network), doubling to 60 s. Default 3000 ms. */
  reconnectMs?: number;
}

const CLOSED = 2;

export function subscribe(topic: "vehicles", options?: SubscribeOptions<VehiclesView>): LiveSubscription<VehiclesView>;
export function subscribe(topic: "alerts", options?: SubscribeOptions<AlertsView>): LiveSubscription<AlertsView>;
export function subscribe(topic: "network", options?: SubscribeOptions<NetworkView>): LiveSubscription<NetworkView>;
export function subscribe(topic: `connections:${string}`, options?: SubscribeOptions<ConnectionsView>): LiveSubscription<ConnectionsView>;
export function subscribe(topic: number, options?: SubscribeOptions<TripView>): LiveSubscription<TripView>;
export function subscribe(topic: Topic, options?: SubscribeOptions): LiveSubscription;
export function subscribe(topic: Topic, options: SubscribeOptions = {}): LiveSubscription {
  const t = resolveTopic(topic);
  const base = (options.baseUrl ?? DEFAULT_LIVE_URL).replace(/\/+$/, "");
  const ES = options.EventSource === undefined ? (globalThis as { EventSource?: EventSourceCtor }).EventSource : options.EventSource;
  const fallback = options.fallback || (() => undefined);
  const fallbackAfter = options.fallbackAfterMs ?? 3000;
  const reconnectBase = options.reconnectMs ?? 3000;
  const silence = options.silenceMs ?? 45_000;
  const probe = options.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;

  const listeners = new Set<() => void>();
  // The last view the service sent (patches apply to this), and its event id.
  let served: LiveView | null = options.initial?.view ?? null;
  let lastEventId: string | null = options.initial?.lastEventId ?? null;
  let clockOffsetMs: number | null = null;
  let state: LiveState = served ? stateOf("live", served) : { status: "connecting", view: null, asOf: null, stale: true, source: null, lastEventId, clockOffsetMs };
  let es: EventSourceLike | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectDelay = reconnectBase;
  let closed = false;

  function stateOf(status: LiveStatus, view: LiveView | null): LiveState {
    return {
      status,
      view,
      asOf: view?.asOf ?? null,
      stale: view ? view.stale || status !== "live" : true,
      source: view?.source ?? null,
      lastEventId,
      clockOffsetMs,
    };
  }
  function set(next: LiveState) {
    state = next;
    for (const l of [...listeners]) l();
  }
  function showFallback() {
    if (served || closed) return; // the service answered once: keep its view
    if (state.status === "fallback") return;
    set(stateOf("fallback", fallback(t) ?? null));
  }
  function lost() {
    if (served) {
      if (state.status !== "reconnecting") set(stateOf("reconnecting", served));
    } else showFallback();
  }

  function retry() {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(open, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 60_000);
  }

  /** Something arrived: the stream is alive. Restart the watch for a silent one. */
  function heard(source: EventSourceLike) {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => {
      if (es !== source) return;
      // Open but silent past three heartbeats: the service (or a proxy) is hung. Say so, and start a new stream.
      source.close();
      es = null;
      lost();
      open();
    }, silence);
  }

  /** The service says the topic doesn't exist: stop. A fallback view, if any, stays. */
  function gone() {
    clearTimeout(fallbackTimer);
    clearTimeout(reconnectTimer);
    clearTimeout(silenceTimer);
    es?.close();
    es = null;
    if (!closed) set({ ...stateOf("not-found", served ?? fallback(t) ?? null), stale: true });
  }

  function open() {
    if (closed) return;
    if (!ES) return lost(); // nothing to follow: a first-paint view stays, marked stale
    const url = new URL(`${base}/sse/${topicPath(t)}`);
    // A new EventSource can't set the Last-Event-ID header; the service also reads this.
    if (lastEventId) url.searchParams.set("lastEventId", lastEventId);
    const source = new ES(url.toString());
    es = source;
    const handle = (type: string) => (ev: { data: string; lastEventId: string }) => {
      if (es !== source) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        return;
      }
      if (type === "snapshot") served = normalizeView(t, data);
      else if (!served) {
        // A patch with nothing to apply it to: start over from a snapshot.
        lastEventId = null;
        source.close();
        es = null;
        retry();
        return;
      } else served = type === "patch" ? applyPatch(t, served, data) : applyFreshness(served, data);
      if (ev.lastEventId) lastEventId = ev.lastEventId;
      reconnectDelay = reconnectBase;
      clearTimeout(fallbackTimer);
      heard(source);
      set(stateOf("live", served));
    };
    source.addEventListener("snapshot", handle("snapshot"));
    source.addEventListener("patch", handle("patch"));
    source.addEventListener("freshness", handle("freshness"));
    // No id and no view change: the stream is alive, and here is the service's clock.
    source.addEventListener("heartbeat", (ev) => {
      if (es !== source) return;
      heard(source);
      try {
        const now = Date.parse((JSON.parse(ev.data) as { now?: string }).now ?? "");
        if (Number.isFinite(now)) clockOffsetMs = now - Date.now();
      } catch {
        /* a heartbeat without a clock still counts */
      }
      if (served && state.status !== "live") set(stateOf("live", served));
      else if (state.clockOffsetMs !== clockOffsetMs) set({ ...state, clockOffsetMs });
    });
    source.addEventListener("not-found", () => {
      if (es === source) gone();
    });
    // A resumed stream with nothing missed sends no event; being open is enough to be live again.
    source.onopen = () => {
      if (es !== source) return;
      heard(source);
      if (served && state.status !== "live") set(stateOf("live", served));
    };
    source.onerror = () => {
      if (es !== source) return;
      lost();
      // CONNECTING: the browser retries by itself, sending Last-Event-ID. CLOSED: it gave up; we retry, unless the
      // service answers the same path with a 404 (an older service, or a proxy, that couldn't send `not-found`).
      if (source.readyState === CLOSED) {
        clearTimeout(silenceTimer);
        source.close();
        es = null;
        if (!probe) return retry();
        probe(`${base}/now/${topicPath(t)}`, { headers: { accept: "application/json" } }).then(
          (res) => (closed ? undefined : res.status === 404 ? gone() : retry()),
          () => (closed ? undefined : retry()),
        );
      }
    };
  }

  if (!served) fallbackTimer = setTimeout(showFallback, fallbackAfter);
  open();

  return {
    topic: t,
    getSnapshot: () => state,
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(fallbackTimer);
      clearTimeout(reconnectTimer);
      clearTimeout(silenceTimer);
      es?.close();
      es = null;
      set({ ...state, status: "closed", stale: true });
    },
  };
}

/**
 * The service's current view for a first paint (`GET /now/...`), with the
 * event id to pass as `initial` to `subscribe`. `null` when the service is
 * unreachable or has nothing yet.
 */
export async function fetchNow(
  topic: Topic,
  options: { baseUrl?: string; fetch?: typeof fetch } = {},
): Promise<{ view: LiveView; lastEventId: string } | null> {
  const t = resolveTopic(topic);
  const base = (options.baseUrl ?? DEFAULT_LIVE_URL).replace(/\/+$/, "");
  try {
    const res = await (options.fetch ?? fetch)(`${base}/now/${topicPath(t)}`, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return { view: normalizeView(t, (await res.json()) as Record<string, unknown>), lastEventId: res.headers.get("X-Last-Event-ID") ?? "" };
  } catch {
    return null;
  }
}

export type { AlertsView, StationView, TripView, VehiclesView };
