/**
 * "Remind me": what happens after a press, loaded then (or on a visit with a reminder pending) and in no page's first
 * script. `islands/useReminder.ts` keeps the static half: the button's state and this device's list, which this file
 * reads and writes through it. The reminder itself is a push from the live service, so it rings with the site closed
 * (docs/roadmap/remind-me.md).
 *
 * Every function takes the operator, trip, stop, time and lead it is about; the only defaults are the three constants.
 */
import { deleteReminder, fetchPushKey, putReminder, type ReminderError, type ReminderOptions, type ReminderTrip } from "@caltrip/data/live/reminders";
import { askPermission, cancelledWords, pending, readReminders, sameTrip, supportState, within, writeReminders, type ReminderTarget, type StoredReminder } from "../islands/useReminder";
import { LIVE_URL } from "./mode";

/** Minutes before departure, until the rider picks another. */
export const DEFAULT_LEAD = 10;
/** An operator whose riders need another default. */
export const LEAD_BY_OPERATOR: Record<string, number> = {};
/** What the rider can pick. */
export const LEADS = [5, 10, 15, 20, 30];

const LEAD_KEY = "caltrip.remind.lead";

/** The lead the rider last picked on this device, else the operator's default. */
export function leadFor(operator: string): number {
  let kept = 0;
  try { kept = Number(localStorage.getItem(LEAD_KEY)); } catch { /* storage blocked: the default */ }
  return LEADS.includes(kept) ? kept : LEAD_BY_OPERATOR[operator] ?? DEFAULT_LEAD;
}
export function rememberLead(lead: number) {
  try { localStorage.setItem(LEAD_KEY, String(lead)); } catch { /* not kept */ }
}

/** The page-only toggle kept `caltrip.remind.<train>`, which never rang. */
export function dropOldKeys() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("caltrip.remind.") && k !== LEAD_KEY) localStorage.removeItem(k);
  } catch { /* storage blocked: nothing there */ }
}

/** The leads that still ring before the timetable's departure. */
export const leadsThatFit = (scheduledAt: string, now: number): number[] => LEADS.filter((m) => Date.parse(scheduledAt) - m * 60_000 > now);

export type Options = Partial<ReminderOptions> & {
  /** The page's clock (ms): the service's, which in a replay is a recorded evening. */
  now?: number;
};
const service = (o: Options): ReminderOptions => ({ baseUrl: o.baseUrl ?? LIVE_URL, fetch: o.fetch, timeoutMs: o.timeoutMs });

export type Outcome =
  | { state: "set"; reminder: StoredReminder }
  /** `rest`: the rider closed the permission prompt. */
  | { state: "rest" | "blocked" | "unavailable" | "offline" }
  | { state: "failed"; error: ReminderError };

/** Thrown inside the flow, to end it with an outcome. */
class Stop extends Error {
  outcome: Outcome;
  constructor(outcome: Outcome) { super(outcome.state); this.outcome = outcome; }
}
const failed = (error: ReminderError): Outcome => (error === "unreachable" && !navigator.onLine ? { state: "offline" } : { state: "failed", error });

const bytesOf = (key: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** The site's worker. `ready` alone would wait for ever on a page where it never registered. */
async function registration(): Promise<ServiceWorkerRegistration> {
  await within(navigator.serviceWorker.register("/sw.js"));
  return within(navigator.serviceWorker.ready);
}

/** This browser's subscription to the service's key. One made with another key can't be sent to, so it is remade. */
async function subscribed(o: Options): Promise<PushSubscription> {
  const key = await fetchPushKey(service(o));
  if (!key.ok) throw new Stop(failed(key.error));
  const want = bytesOf(key.key);
  const { pushManager } = await registration();
  const have = await within(pushManager.getSubscription());
  if (have) {
    const its = new Uint8Array(have.options?.applicationServerKey ?? new ArrayBuffer(0));
    if (its.length === want.length && its.every((b, i) => b === want[i])) return have;
    // The reminders posted with it can't ring from here on, even if the browser takes past the deadline to say so.
    await within(have.unsubscribe().then(() => loseHold(readReminders().filter((r) => r.endpoint === have.endpoint))));
  }
  try {
    return await within(pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want }));
  } catch (e) {
    // Firefox's private windows and browsers built without a push service refuse outright; AbortError is a push
    // service that couldn't be reached.
    if (["NotAllowedError", "NotSupportedError", "SecurityError"].includes((e as { name?: string } | null)?.name ?? "")) throw new Stop({ state: Notification.permission === "denied" ? "blocked" : "unavailable" });
    throw e;
  }
}

/** The last step under way for each trip. */
const turns = new Map<string, Promise<unknown>>();
/**
 * Runs `f` once the trip's last step has settled. A reminder posted again under another endpoint gets another id, so an
 * Undo in the meantime waits for that id; removing only the old one would leave the new one to ring.
 */
function inTurn<T>(t: ReminderTrip, f: () => Promise<T>): Promise<T> {
  const key = [t.operator, t.trip, t.stop, Date.parse(t.scheduledAt)].join("|");
  const turn = (turns.get(key) ?? Promise.resolve()).then(f, f);
  turns.set(key, turn);
  return turn;
}

/** Posts one reminder and keeps it on this device. */
async function post(t: ReminderTarget | StoredReminder, leadMinutes: number, sub: PushSubscription, o: Options): Promise<Outcome> {
  const { keys } = sub.toJSON();
  const trip = { operator: t.operator, trip: t.trip, stop: t.stop, scheduledAt: t.scheduledAt };
  const res = await putReminder({ subscription: { endpoint: sub.endpoint, keys: { p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" } }, kind: "depart", ...trip, leadMinutes }, service(o));
  if (!res.ok) return failed(res.error);
  const reminder: StoredReminder = { ...res.reminder, kind: "depart", ...trip, leadMinutes, endpoint: sub.endpoint };
  const now = o.now ?? Date.now();
  writeReminders([...readReminders().filter((r) => !sameTrip(r, t) && pending(r, now)), reminder]);
  return { state: "set", reminder };
}

/** The errors that another try can't change. */
const FINAL: ReminderError[] = ["operator", "unknown-trip", "mismatch", "lead", "past", "too-far", "cancelled"];

/** Posts again the pending reminders the service holds for an endpoint this browser no longer has. */
async function repost(sub: PushSubscription, o: Options) {
  const now = o.now ?? Date.now();
  for (const r of readReminders()) {
    if (r.endpoint === sub.endpoint || !pending(r, now)) continue;
    await inTurn(r, async () => {
      if (!readReminders().some((x) => x.id === r.id)) return; // removed since
      const out = await post(r, r.leadMinutes, sub, o);
      if (out.state === "failed" && FINAL.includes(out.error)) writeReminders(readReminders().filter((x) => x.id !== r.id));
      else if (out.state !== "set") loseHold([r]);
    });
  }
}
/** Nothing will ring for these until they are posted again: an empty endpoint says so, and the next visit tries. */
const loseHold = (lost: StoredReminder[]) => writeReminders(readReminders().map((r) => (lost.some((x) => x.id === r.id) ? { ...r, endpoint: "" } : r)));

/**
 * The press: permission, the service's key, the subscription, the post. The permission prompt needs the tap itself, so
 * it is asked for before the first `await`; a caller that had to load this file first has asked already and passes the
 * answer on. If by the time the rider answers nobody wants it any more (`wanted`: the card has moved on, or the button
 * was pressed again), nothing is sent. Every step after the prompt has a deadline. Also changes the lead of a reminder that is set (the same trip keeps its id).
 */
export async function setReminder(t: ReminderTarget, lead: number, o: Options & { permission?: Promise<NotificationPermission>; wanted?: () => boolean; onSaving?: () => void } = {}): Promise<Outcome> {
  const support = supportState();
  if (support !== "rest") return { state: support };
  const asked = o.permission ?? askPermission();
  try {
    const answer = await asked;
    if (answer !== "granted") return { state: answer === "denied" ? "blocked" : "rest" };
    if (o.wanted && !o.wanted()) return { state: "rest" };
    o.onSaving?.();
    dropOldKeys();
    const sub = await subscribed(o);
    const out = await inTurn(t, () => post(t, lead, sub, o));
    await repost(sub, o);
    return out;
  } catch (e) {
    return e instanceof Stop ? e.outcome : failed("unexpected");
  }
}

/** Another lead for a reminder, remembered for the next one once the service has taken it. */
export async function changeLead(t: ReminderTarget, lead: number, o: Parameters<typeof setReminder>[2] = {}): Promise<Outcome> {
  const out = await setReminder(t, lead, o);
  if (out.state === "set") rememberLead(lead);
  return out;
}

/** Undo. False when the service didn't answer: the reminder is still set, and still rings. */
export function removeReminder(reminder: StoredReminder, o: Options = {}): Promise<boolean> {
  return inTurn(reminder, async () => {
    const id = readReminders().find((r) => sameTrip(r, reminder))?.id ?? reminder.id;
    const res = await deleteReminder(id, service(o));
    if (res.ok) writeReminders(readReminders().filter((r) => r.id !== id));
    return res.ok;
  });
}

/** On a visit with reminders pending: if this browser's subscription has changed or expired, post them again. */
export async function refreshReminders(o: Options = {}): Promise<void> {
  dropOldKeys();
  const now = o.now ?? Date.now();
  const list = readReminders().filter((r) => pending(r, now));
  if (!list.length || supportState() !== "rest" || Notification.permission !== "granted") return;
  let lost: StoredReminder[] = [];
  try {
    const have = await within((await registration()).pushManager.getSubscription());
    lost = list.filter((r) => r.endpoint !== have?.endpoint);
    if (lost.length) await repost(await subscribed(o), o);
  } catch {
    loseHold(lost.filter((l) => readReminders().some((r) => r.id === l.id && r.endpoint === l.endpoint)));
  }
}

/** The sentence under the button for a state that needs one. */
export function helpFor(out: Outcome, t: ReminderTarget, lead: number, now: number): string | undefined {
  if (out.state === "blocked") return "Notifications are blocked for this site. Allow them in your browser's site settings, or add the departure to your calendar.";
  if (out.state === "unavailable") return `${LIVE_URL ? "This browser can't show reminders from this site." : "This copy of the site has no live service to send reminders."} Add the departure to your calendar instead.`;
  if (out.state !== "failed") return undefined;
  switch (out.error) {
    case "past": {
      const left = Math.floor((Date.parse(t.scheduledAt) - now) / 60_000);
      return left > 0 ? `It leaves in ${left} min, too soon for a ${lead} min reminder.` : "It's leaving now or has left, too late for a reminder.";
    }
    case "operator": case "unknown-trip": case "mismatch": return `The reminder service doesn't have ${t.tripName} at this time. Add it to your calendar instead.`;
    case "cancelled": return cancelledWords(t);
    case "too-far": return "Reminders can be set up to 7 days ahead. Add it to your calendar instead.";
    case "too-many": return "This browser has as many reminders as it can hold. Remove one, or add this one to your calendar.";
    case "too-many-requests": return "Too many tries in a row. Wait a minute and try again, or add it to your calendar.";
    case "push-off": case "full": return "Reminders aren't available right now. Try again later, or add it to your calendar.";
    default: return "The reminder service didn't take it. Try again, or add it to your calendar.";
  }
}

/** RFC 5545 text: backslash, semicolon, comma and line breaks escaped. */
const escaped = (v: string) => v.replace(/[\\;,]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");
/** A content line of at most 75 octets; the rest goes on lines that start with a space, never splitting a character. */
function folded(line: string): string {
  const size = new TextEncoder();
  let out = "", used = 0;
  for (const c of line) {
    const n = size.encode(c).length;
    if (used + n > 75) { out += "\r\n "; used = 1; }
    out += c;
    used += n;
  }
  return out;
}
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, "");

/** The departure as a calendar file with an alarm, for where a push can't be had. */
export function calendarFile(t: ReminderTarget, lead: number, now = Date.now()): { name: string; text: string } {
  const at = Date.parse(t.scheduledAt);
  const text = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Caltrip//Remind me//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escaped([t.operator, t.trip, t.stop, utc(at)].join("-"))}@caltrip`,
    `DTSTAMP:${utc(now)}`, `DTSTART:${utc(at)}`,
    `SUMMARY:${escaped(`${t.tripName} leaves ${t.stopName}`)}`,
    `LOCATION:${escaped(t.stopName)}`,
    `DESCRIPTION:${escaped("This is the timetable time. It doesn't follow delays: check Caltrip before you go.")}`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escaped(`${t.tripName} leaves ${t.stopName} in ${lead} min by the timetable`)}`, `TRIGGER:-PT${lead}M`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].map((l) => folded(l) + "\r\n").join("");
  return { name: `caltrip-${t.tripName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.ics`, text };
}
