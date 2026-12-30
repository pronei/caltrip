/**
 * "Remind me", the part in the page's first script: which state the button is in, from this device's list of
 * reminders and what the browser allows. Everything a press does is `lib/remind.ts`, loaded then. The list and the
 * two browser checks live here because both halves use them and only this one is always loaded.
 */
import { useEffect, useReducer, useRef, useState } from "react";
import type { ReminderFired, ReminderReceipt, ReminderTrip } from "@caltrip/data/live/reminders";
import type { RemindButtonProps, RemindNoteProps, RemindState, ToastMessage } from "@caltrip/ui";
import { LIVE_URL } from "../lib/mode";
import { SYSTEM_KEY } from "../lib/system";

/** A departure to be reminded of. `scheduledAt` carries the stop's own offset: the button's time is read in it. */
export interface ReminderTarget extends ReminderTrip {
  /** For the calendar file and messages: "Train 526", "San Francisco". */
  tripName: string;
  stopName: string;
}

/** A reminder as this device keeps it. */
export interface StoredReminder extends ReminderTrip, ReminderReceipt {
  kind: "depart";
  leadMinutes: number;
  /** The subscription it was posted with; empty when the service doesn't hold it for this browser any more. */
  endpoint: string;
}

export const REMINDERS_KEY = "caltrip.reminders";
const listeners = new Set<() => void>();
/** This visit's list, used where storage is blocked or full. */
let memory: StoredReminder[] | null = null;

export function readReminders(): StoredReminder[] {
  if (memory) return memory;
  try {
    const list: unknown = JSON.parse(localStorage.getItem(REMINDERS_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === "string" && typeof r.endpoint === "string" && typeof r.leadMinutes === "number" && Date.parse(r.scheduledAt) > 0) : [];
  } catch {
    return [];
  }
}
export function writeReminders(list: StoredReminder[]) {
  try {
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(list));
    memory = null;
  } catch {
    memory = list;
  }
  for (const l of [...listeners]) l();
}

export const sameTrip = (a: ReminderTrip, b: ReminderTrip): boolean =>
  a.operator === b.operator && a.trip === b.trip && a.stop === b.stop && Date.parse(a.scheduledAt) === Date.parse(b.scheduledAt);

/** When it rings (ms), as the service said when it was set; without that, the lead before the timetable's departure. */
const ringsAt = (r: StoredReminder): number => Date.parse(r.fireAt) || Date.parse(r.scheduledAt) - r.leadMinutes * 60_000;
/**
 * When the service has dropped it for certain (ms): 15 minutes after the timetable's departure. A later delay moves the
 * ring past `ringsAt`, so until this it can still ring, and can be removed.
 */
const endsAt = (r: StoredReminder): number => Date.parse(r.expiresAt) || Date.parse(r.scheduledAt) + 15 * 60_000;
/** The service may still hold it. Afterwards it is over, whether or not a page was open to hear the worker say it rang. */
export const pending = (r: StoredReminder, now: number): boolean => endsAt(r) > now;

/** `p`, or a rejection after `ms`: the browser's push calls have no deadline of their own. */
export function within<T>(p: Promise<T>, ms = 10_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("took too long")), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** 511 calls a departure cancelled when the train doesn't run and when it skips the stop. */
export const cancelledWords = (t: ReminderTarget): string => `511 reports ${t.tripName} cancelled at ${t.stopName}, so there is nothing to remind you of.`;

/**
 * What this browser can do now. No `PushManager` is an iPhone outside a Home Screen app; no service worker, a Firefox
 * private window; and with no live service (the scenario, a build without one) nothing could send the push.
 */
export function supportState(): "rest" | "unavailable" | "blocked" | "offline" {
  if (!LIVE_URL || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  return navigator.onLine ? "rest" : "offline";
}

/** The prompt. Call it in the click itself, before any `await`: Safari and Firefox need the tap. */
export function askPermission(): Promise<NotificationPermission> {
  if (Notification.permission === "granted") return Promise.resolve("granted");
  try { return Promise.resolve(Notification.requestPermission()); } catch { return Promise.resolve("default"); }
}

/** "HH:MM" of a moment on the wall clock of `scheduledAt`'s own offset. */
function clockAt(ms: number, scheduledAt: string): string {
  const o = /([+-])(\d\d):(\d\d)$/.exec(scheduledAt);
  const minutes = o ? (Number(o[2]) * 60 + Number(o[3])) * (o[1] === "-" ? -1 : 1) : 0;
  return new Date(ms + minutes * 60_000).toISOString().slice(11, 16);
}
const at12 = (t: string) => `${Number(t.slice(0, 2)) % 12 || 12}${t.slice(2)} ${t < "12" ? "AM" : "PM"}`;

type Lib = typeof import("../lib/remind");
type Outcome = import("../lib/remind").Outcome;
/** The last press on a target: under way (`busy`), or what it came to when the device's list doesn't say it. */
type Flow = { key: string; busy?: "asking" | "saving"; out?: Outcome; lead?: number; help?: string };

export type UseReminder = {
  /** The kit's `remind` prop; undefined without a target. */
  remind: { button: RemindButtonProps; note: RemindNoteProps } | undefined;
  /** For `Toast`: "Reminder set for 6:10 PM", with Undo. The same object until it changes. */
  toast: ToastMessage | null;
  dismissToast: () => void;
};

/** How long "Allow notifications…" stays for a prompt the rider ignores; an answer after that still counts. */
const ASKING_MS = 20_000;
const RANG = "#rang=";

/**
 * The button for `target` (null while there is none). `offsetMs` is the service's clock minus this device's
 * (`nowOffsetMs`), so a replay's evening isn't over before it starts; until it is known (`clockKnown`) nothing is
 * dropped from the device's list for being over. `cancelled`: 511 says the train is, so there is nothing to set.
 */
export function useReminder(target: ReminderTarget | null, { offsetMs = 0, clockKnown = true, cancelled = false }: { offsetMs?: number; clockKnown?: boolean; cancelled?: boolean } = {}): UseReminder {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // The server's HTML and the first render say "Remind me"; the device is read after that.
  const [hydrated, setHydrated] = useState(false);
  const [lib, setLib] = useState<Lib | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [href, setHref] = useState<string>();
  // The press under way and the target it was for. Each press takes the next number, and one that is no longer the
  // latest changes nothing on the page when it settles.
  const busy = useRef<{ key: string; step: "asking" | "saving" } | null>(null);
  const press = useRef(0);

  const key = target ? [target.operator, target.trip, target.stop, target.scheduledAt].join("|") : "";
  const latest = useRef({ key, offsetMs });
  latest.current = { key, offsetMs };
  const now = () => Date.now() + latest.current.offsetMs;
  const load = () => within(import("../lib/remind")).then((m) => { setLib(m); return m; });
  const drop = () => { press.current++; busy.current = null; setFlow(null); };

  useEffect(() => {
    setHydrated(true);
    const stored = (e: StorageEvent) => { if (e.key === REMINDERS_KEY) redraw(); };
    const rang = (id: string) => {
      writeReminders(readReminders().filter((r) => r.id !== id));
      setToast(null);
    };
    const fired = (e: MessageEvent) => {
      const m = e.data as ReminderFired | null;
      if (m?.type !== "caltrip-reminder-fired") return;
      rang(m.id);
      // A tap is about a Caltrain train, whatever system another tab chose since. One that opens the page has the head
      // script do this (components/SystemStore.astro).
      if (m.tapped) try { localStorage.setItem(SYSTEM_KEY, "caltrain"); } catch { /* not kept */ }
    };
    // Opened from the notification: the worker puts the reminder's id in the address (sw.js.ts).
    const tapped = () => {
      if (!location.hash.startsWith(RANG)) return;
      rang(location.hash.slice(RANG.length));
      history.replaceState(history.state, "", location.pathname + location.search);
    };
    tapped();
    const worker = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    listeners.add(redraw);
    worker?.addEventListener("message", fired);
    addEventListener("storage", stored);
    addEventListener("hashchange", tapped);
    addEventListener("online", redraw);
    addEventListener("offline", redraw);
    // Back from the browser's settings, where the rider may have allowed notifications.
    document.addEventListener("visibilitychange", redraw);
    if (readReminders().length) load().then((m) => m.refreshReminders({ now: now() })).catch(() => {});
    return () => {
      listeners.delete(redraw);
      worker?.removeEventListener("message", fired);
      removeEventListener("storage", stored);
      removeEventListener("hashchange", tapped);
      removeEventListener("online", redraw);
      removeEventListener("offline", redraw);
      document.removeEventListener("visibilitychange", redraw);
    };
  }, []);

  const held = hydrated && target ? readReminders().find((r) => sameTrip(r, target) && pending(r, now())) : undefined;

  /** Calls `f` at `at` (ms, on the page's clock), unless that has gone. */
  const when = (at: number, f: () => void) => {
    const left = at - now();
    if (!(left > 0) || left > 2 ** 31 - 1) return;
    const id = setTimeout(f, left);
    return () => clearTimeout(id);
  };
  // A press belongs to the train it was for. One still at the prompt when the card moves on is given up; one already
  // being saved goes on, and holds up nothing here.
  useEffect(() => {
    if (busy.current && busy.current.key !== key) {
      if (busy.current.step === "asking") drop();
      busy.current = null;
    }
    return target ? when(Date.parse(target.scheduledAt), () => { drop(); setToast(null); }) : undefined;
  }, [key, offsetMs]);
  // Once the service has dropped a reminder it leaves the list.
  const next = held ? endsAt(held) : 0;
  useEffect(() => {
    const over = () => { const all = readReminders(), left = all.filter((r) => pending(r, now())); if (left.length < all.length) writeReminders(left); };
    if (clockKnown) over();
    return when(next, () => { setToast(null); if (clockKnown) over(); redraw(); });
  }, [next, offsetMs, clockKnown]);
  // A prompt that is ignored: the button can be pressed again, and an answer to this one is still taken.
  const asking = flow?.busy === "asking";
  useEffect(() => {
    if (!asking) return;
    const id = setTimeout(() => setFlow(null), ASKING_MS);
    return () => clearTimeout(id);
  }, [asking]);

  const support = hydrated ? supportState() : "rest";
  const mine = flow?.key === key ? flow : null;
  const out = mine?.out;
  const allowed = support === "rest" || support === "offline";
  // Without the permission there is no subscription either, so nothing kept from before will ring.
  const rings = held?.endpoint && allowed && Notification.permission === "granted" ? held : undefined;
  const state: RemindState = cancelled && target ? "unavailable" : mine?.busy ?? (rings ? "set" : support !== "rest" ? support : (held && Notification.permission === "granted") || out?.state === "failed" ? "failed" : out?.state === "unavailable" ? "unavailable" : "rest");

  /** Takes the next number, or null while this target's last press is being saved. At the prompt, asking again is fine. */
  const begin = (k: string, step: "asking" | "saving") => {
    if (busy.current?.key === k && busy.current.step === "saving") return null;
    busy.current = { key: k, step };
    setToast(null);
    const mine = ++press.current;
    const wanted = () => press.current === mine;
    return { wanted, finish: (f: Flow | null) => { if (wanted()) { busy.current = null; setFlow(f); } } };
  };

  const undo = (r: StoredReminder, k: string) => {
    const run = begin(k, "saving");
    if (!run) return;
    load().then((m) => m.removeReminder(r)).catch(() => false)
      .then((ok) => run.finish(ok ? null : { key: k, help: "Couldn't remove it, so it will still ring. Try again." }));
  };

  /** Sets the reminder, or with `lead` sets it (again) at that lead. */
  const start = (t: ReminderTarget, lead?: number) => {
    const can = supportState();
    if (can === "offline") return;
    const granted = can === "rest" && Notification.permission === "granted";
    const run = begin(key, can === "rest" && !granted ? "asking" : "saving");
    if (!run) return;
    // In the tap itself, before the import below.
    const permission = can === "rest" ? askPermission() : undefined;
    // A new lead leaves the button as it is until the service has taken it.
    setFlow({ key, busy: can !== "rest" || rings ? undefined : granted ? "saving" : "asking" });
    (async () => {
      const m = await load();
      const minutes = lead ?? m.leadFor(t.operator);
      const o = { permission, now: now(), wanted: run.wanted, onSaving: () => { busy.current = { key, step: "saving" }; if (!rings) setFlow({ key, busy: "saving" }); } };
      const got = await (lead === undefined ? m.setReminder(t, minutes, o) : m.changeLead(t, minutes, o));
      if (!run.wanted()) return;
      const known = got.state === "failed" && (got.error === "past" || got.error === "cancelled");
      // A lead that couldn't be changed leaves the reminder as it was, and the note goes on saying when it rings.
      if (got.state !== "set") return run.finish({ key, out: got, lead: minutes, help: rings && !known ? "Couldn't change it. Try again." : m.helpFor(got, t, minutes, now()) });
      run.finish(null);
      if (!rings && latest.current.key === key) {
        setToast({ message: `Reminder set for ${at12(clockAt(ringsAt(got.reminder), t.scheduledAt))}`, icon: "bell", action: { label: "Undo", onClick: () => undo(got.reminder, key) } });
      }
    })().catch(() => run.finish({ key, out: { state: "failed", error: "unreachable" }, help: "Couldn't load reminders. Check your connection and try again." }));
  };

  const late = out?.state === "failed" && out.error === "past";
  const gone = out?.state === "failed" && out.error === "cancelled";
  const lead = rings?.leadMinutes ?? mine?.lead ?? held?.leadMinutes ?? (target && lib ? lib.leadFor(target.operator) : 0);
  // Asked for (a press), or a reminder the service has lost. Not on arrival: the button's own words are enough.
  const explains = state === "failed" || (Boolean(mine) && (state === "blocked" || state === "unavailable"));
  const calendar = Boolean(target && lib && explains && !late && !gone && !cancelled);
  useEffect(() => {
    if (!calendar) return;
    const url = URL.createObjectURL(new Blob([lib!.calendarFile(target!, lead, now()).text], { type: "text/calendar;charset=utf-8" }));
    setHref(url);
    return () => { setHref(undefined); URL.revokeObjectURL(url); };
  }, [calendar, key, lead]);

  const dismissToast = () => setToast(null);
  if (!target) return { remind: undefined, toast, dismissToast };

  // Always there, so its words are announced as they come (it is a status region); empty at rest.
  let note: RemindNoteProps = { state, lead };
  if (cancelled) note = { state, lead, help: cancelledWords(target) };
  else if (rings && state === "set") {
    const fit = lib?.leadsThatFit(target.scheduledAt, now());
    const leads = lib?.LEADS.filter((m) => m === lead || fit!.includes(m));
    // Where the button's time comes from: the service worked it out when the reminder was set, and follows 511 from there.
    const at = at12(clockAt(ringsAt(rings), target.scheduledAt)), live = rings.basis === "live";
    const basis = rings.illustrative ? (live ? `${at} counts delays from a replayed 511 recording (illustrative), on its clock.` : "By the timetable, on the clock of a replayed 511 recording (illustrative).")
      : live ? `${at} counts 511's live times from when you set it. If they change, so does the reminder.` : "By the timetable for now. If 511 reports a delay, it rings later.";
    note = { state, lead, help: mine?.help ?? basis, ...(leads && leads.length > 1 ? { leads, onLeadChange: (m: number) => { if (m !== lead) start(target, m); } } : {}) };
  } else if (explains) {
    const leads = late ? lib?.leadsThatFit(target.scheduledAt, now()) : undefined;
    note = {
      state, lead,
      help: mine?.help ?? (lib && state !== "failed" ? lib.helpFor({ state } as Outcome, target, lead, now()) : state === "failed" ? "The reminder service no longer has this one. Set it again, or add it to your calendar." : undefined),
      ...(leads?.length ? { leads, onLeadChange: (m: number) => start(target, m) } : {}),
      ...(calendar && href ? { calendarHref: href, calendarDownload: lib!.calendarFile(target, lead, now()).name } : {}),
      ...(state === "failed" && !late && !gone ? { onRetry: () => start(target, held?.leadMinutes) } : {}),
    };
  }
  return {
    remind: {
      button: { state, disabled: cancelled || undefined, at: rings ? clockAt(ringsAt(rings), target.scheduledAt) : undefined, onPress: () => (cancelled ? undefined : rings ? undo(rings, key) : start(target)) },
      note,
    },
    toast, dismissToast,
  };
}
