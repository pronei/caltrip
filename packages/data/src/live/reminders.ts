/**
 * Reminders, sent by Web Push from the live service (`GET /push/key`, `POST /reminders`, `DELETE /reminders/{id}`;
 * services/live, docs/roadmap/remind-me.md). A reminder names its own operator, trip, stop, scheduled departure and
 * lead. The service checks them against the timetable and writes the notification's text itself. There is no account:
 * the push subscription is the identity, and a reminder's id is what deletes it. No schedule is imported here.
 */

/** What a reminder is about: one trip's scheduled departure from one stop. */
export interface ReminderTrip {
  /** "caltrain" */
  operator: string;
  /** "526" */
  trip: string;
  /** The stop's id: "san-francisco". */
  stop: string;
  /** The timetable's departure, RFC 3339 with the stop's own offset: "2026-12-28T18:20:00-08:00". */
  scheduledAt: string;
}

export interface ReminderSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** The body of `POST /reminders`. */
export interface ReminderRequest extends ReminderTrip {
  subscription: ReminderSubscription;
  kind: "depart";
  /** 1 to 120. */
  leadMinutes: number;
}

/** What `POST /reminders` answers. */
export interface ReminderReceipt {
  id: string;
  /** When it rings as things stand: a live delay moves it. */
  fireAt: string;
  basis: "live" | "timetable";
  expiresAt: string;
  /** The service is replaying a recording: its live times are real 511 data, but not about now. Absent otherwise. */
  illustrative?: true;
}

/** What the service pushes; the service worker shows it as it is. */
export interface ReminderPayload {
  v: 1;
  id: string;
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** What the service worker tells open pages once it has shown a reminder, and the one a tap on it brings forward. */
export interface ReminderFired {
  type: "caltrip-reminder-fired";
  id: string;
  /** The rider tapped it and this page was already open. */
  tapped?: true;
}

const CODES = ["push-off", "bad-request", "origin", "too-many", "operator", "unknown-trip", "mismatch", "lead", "past", "too-far", "endpoint-host", "cancelled", "full", "too-large", "content-type", "too-many-requests"] as const;
/** What these statuses mean when the answer has no code of the service's (a proxy in front of it can send them too). */
const BY_STATUS = { 413: "too-large", 415: "content-type", 429: "too-many-requests" } as const;

/**
 * The service's own code (`too-many` is reminders on this subscription, `too-many-requests` is writes a minute);
 * `cancelled` when 511 says the trip is cancelled or skips the stop; `unreachable` when no answer came; `unexpected` for any other answer.
 */
export type ReminderError = (typeof CODES)[number] | "unreachable" | "unexpected";

export interface ReminderFailure {
  ok: false;
  error: ReminderError;
  /** The answer's status; 0 when there was none. */
  status: number;
  /** From `Retry-After`, when the answer had one the page may read. */
  retryAfterSeconds?: number;
}

export interface ReminderOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Give up on an answer after this long. Default 10 000 ms. */
  timeoutMs?: number;
}

/** The answer and its JSON (null when it isn't any), or why there is none. The deadline covers the body too; a refusal whose body misses it still has its status and headers. */
async function send(path: string, init: RequestInit, o: ReminderOptions): Promise<{ ok: true; status: number; body: unknown } | ReminderFailure> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), o.timeoutMs ?? 10_000);
  let res: Response, body: unknown;
  try {
    res = await (o.fetch ?? fetch)(`${o.baseUrl.replace(/\/+$/, "")}${path}`, { ...init, signal: stop.signal });
    body = await res.json().catch(() => null);
    if (stop.signal.aborted && res.ok) throw stop.signal.reason;
  } catch {
    return { ok: false, error: "unreachable", status: 0 };
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return { ok: true, status: res.status, body };
  const error = CODES.find((c) => c === (body as { error?: unknown } | null)?.error) ?? BY_STATUS[res.status as keyof typeof BY_STATUS] ?? "unexpected";
  const after = Number(res.headers.get("retry-after"));
  return { ok: false, error, status: res.status, ...(after > 0 ? { retryAfterSeconds: after } : {}) };
}

const unexpected = (res: { status: number }): ReminderFailure => ({ ok: false, error: "unexpected", status: res.status });

/** `GET /push/key`: the service's public key (base64url, a 65-byte P-256 point), for `pushManager.subscribe`. */
export async function fetchPushKey(options: ReminderOptions): Promise<{ ok: true; key: string } | ReminderFailure> {
  const res = await send("/push/key", { headers: { accept: "application/json" } }, options);
  if (!res.ok) return res;
  const body = res.body as { key?: unknown } | null;
  return typeof body?.key === "string" && body.key ? { ok: true, key: body.key } : unexpected(res);
}

/** `POST /reminders`: a new reminder (`created`), or the same one with its lead updated. */
export async function putReminder(request: ReminderRequest, options: ReminderOptions): Promise<{ ok: true; created: boolean; reminder: ReminderReceipt } | ReminderFailure> {
  const res = await send("/reminders", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(request) }, options);
  if (!res.ok) return res;
  const r = res.body as ReminderReceipt | null;
  if (!r || typeof r.id !== "string" || !r.id || Number.isNaN(Date.parse(r.fireAt)) || Number.isNaN(Date.parse(r.expiresAt))) return unexpected(res);
  return { ok: true, created: res.status === 201, reminder: { id: r.id, fireAt: r.fireAt, basis: r.basis === "live" ? "live" : "timetable", expiresAt: r.expiresAt, ...(r.illustrative === true ? { illustrative: true as const } : {}) } };
}

/** `DELETE /reminders/{id}`; one the service no longer has counts as deleted. */
export async function deleteReminder(id: string, options: ReminderOptions): Promise<{ ok: true } | ReminderFailure> {
  const res = await send(`/reminders/${encodeURIComponent(id)}`, { method: "DELETE" }, options);
  return res.ok ? { ok: true } : res;
}
