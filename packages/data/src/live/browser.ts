/**
 * Browser entry: "@caltrip/data/live/browser". Follows one `services/live`
 * stream over EventSource and keeps the current view, with or without a 511
 * key and with or without the service running. No Node imports, no schedule.
 *
 *   const live = subscribe("san-jose-diridon", { baseUrl: import.meta.env.PUBLIC_LIVE_URL });
 *   const state = useSyncExternalStore(live.listen, live.getSnapshot);
 *
 * Reconnects resume with Last-Event-ID, so a dropped connection gets exactly
 * the events it missed. Until the service has answered (or when it can't be
 * reached at all) the state is the fixture scenario, labelled `source:
 * "fixture"` and stale. Once the service has answered, a lost connection keeps
 * its last view and marks it stale; it never falls back to the fixture.
 */
import { fixtureView } from "./fallback.ts";
import {
  applyFreshness,
  applyPatch,
  normalizeView,
  resolveTopic,
  topicPath,
  type LiveView,
  type ResolvedTopic,
  type StationView,
  type Topic,
  type TripView,
  type VehiclesView,
} from "./views.ts";

export * from "./views.ts";
export { fixtureView } from "./fallback.ts";

export const DEFAULT_LIVE_URL = "http://localhost:8787";

/**
 * - `connecting`: nothing heard yet.
 * - `live`: following the service.
 * - `reconnecting`: had the service, lost it; `view` is the last one, `stale` is true.
 * - `fallback`: the service hasn't answered; `view` is the fixture scenario (or null if it has nothing for this topic).
 * - `closed`: `close()` was called.
 */
export type LiveStatus = "connecting" | "live" | "reconnecting" | "fallback" | "closed";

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
  /** The view to show when the service can't be reached. Default: the fixture scenario. `false` for none. */
  fallback?: false | ((topic: ResolvedTopic) => LiveView | undefined);
  /** A first-paint view from `fetchNow` and its id, to go live without a gap. */
  initial?: { view: V; lastEventId: string };
  /** Delay before reopening a stream the browser gave up on (404, network), doubling to 60 s. Default 3000 ms. */
  reconnectMs?: number;
}

const CLOSED = 2;

export function subscribe(topic: "vehicles", options?: SubscribeOptions<VehiclesView>): LiveSubscription<VehiclesView>;
export function subscribe(topic: number, options?: SubscribeOptions<TripView>): LiveSubscription<TripView>;
export function subscribe(topic: Topic, options?: SubscribeOptions): LiveSubscription;
export function subscribe(topic: Topic, options: SubscribeOptions = {}): LiveSubscription {
  const t = resolveTopic(topic);
  const base = (options.baseUrl ?? DEFAULT_LIVE_URL).replace(/\/+$/, "");
  const ES = options.EventSource === undefined ? (globalThis as { EventSource?: EventSourceCtor }).EventSource : options.EventSource;
  const fallback = options.fallback === false ? () => undefined : (options.fallback ?? fixtureView);
  const fallbackAfter = options.fallbackAfterMs ?? 3000;
  const reconnectBase = options.reconnectMs ?? 3000;

  const listeners = new Set<() => void>();
  // The last view the service sent (patches apply to this), and its event id.
  let served: LiveView | null = options.initial?.view ?? null;
  let lastEventId: string | null = options.initial?.lastEventId ?? null;
  let state: LiveState = served ? stateOf("live", served) : { status: "connecting", view: null, asOf: null, stale: true, source: null, lastEventId };
  let es: EventSourceLike | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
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
      set(stateOf("live", served));
    };
    source.addEventListener("snapshot", handle("snapshot"));
    source.addEventListener("patch", handle("patch"));
    source.addEventListener("freshness", handle("freshness"));
    // A resumed stream with nothing missed sends no event; being open is enough to be live again.
    source.onopen = () => {
      if (es !== source || !served) return;
      if (state.status !== "live") set(stateOf("live", served));
    };
    source.onerror = () => {
      if (es !== source) return;
      lost();
      // CONNECTING: the browser retries by itself, sending Last-Event-ID. CLOSED: it gave up; we retry.
      if (source.readyState === CLOSED) {
        source.close();
        es = null;
        retry();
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

export type { StationView, TripView, VehiclesView };
