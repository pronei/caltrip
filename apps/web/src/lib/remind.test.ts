// @vitest-environment jsdom
// "Remind me" in the page. The browser's Notification, PushManager and service worker, and the live service, are stubs:
// no push service is contacted.
import { act } from "preact/test-utils";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const NOW = Date.parse("2026-12-28T17:00:00-08:00");
const target = { operator: "caltrain", trip: "526", stop: "san-francisco", scheduledAt: "2026-12-28T18:20:00-08:00", tripName: "Train 526", stopName: "San Francisco" };
const other = { ...target, operator: "bart", trip: "R7", stop: "embarcadero", scheduledAt: "2026-12-28T19:00:00-08:00", tripName: "Red 7", stopName: "Embarcadero" };
const KEY = "BAUG", OLD_KEY = "BAUH";
const bytes = (k: string) => Uint8Array.from(atob(k), (c) => c.charCodeAt(0)).buffer;

let log: string[];
let remind: typeof import("./remind");
let store: typeof import("../islands/useReminder");
let requestPermission: ReturnType<typeof vi.fn>;
let sub: ReturnType<typeof subscription> | null;
let subscribe: ReturnType<typeof vi.fn>;
let reply: (body: any) => Response;
let posts: any[];
let deletes: string[];
let deleteStatus: number;
let worker: EventTarget;

const subscription = (endpoint: string, key = KEY) => ({
  endpoint, options: { applicationServerKey: bytes(key) },
  toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "p", auth: "a" } }),
  unsubscribe: vi.fn(async () => { sub = null; return true; }),
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const receipt = (b: any) => ({ id: `id-${b.trip}`, fireAt: new Date(Date.parse(b.scheduledAt) - b.leadMinutes * 60_000).toISOString(), basis: "timetable", expiresAt: new Date(Date.parse(b.scheduledAt) + 15 * 60_000).toISOString() });
const permission = (p: NotificationPermission) => { (Notification as any).permission = p; };
const online = (on: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(on);

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
  localStorage.clear();
  log = []; posts = []; deletes = []; sub = null; deleteStatus = 204;
  reply = (b) => json(201, receipt(b));
  requestPermission = vi.fn(() => { log.push("permission"); permission("granted"); return Promise.resolve("granted"); });
  vi.stubGlobal("Notification", { permission: "default", requestPermission });
  vi.stubGlobal("PushManager", class {});
  let made = 0;
  subscribe = vi.fn(async () => { log.push("subscribe"); return (sub = subscription(`https://push.example/${++made}`)); });
  const registration = { pushManager: { getSubscription: async () => sub, subscribe } };
  worker = Object.assign(new EventTarget(), { register: vi.fn(async () => registration), ready: Promise.resolve(registration) });
  Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/push/key")) { log.push("key"); return json(200, { key: KEY }); }
    if (init?.method === "DELETE") { deletes.push(url); return new Response(null, { status: deleteStatus }); }
    log.push("post");
    posts.push(JSON.parse(init!.body as string));
    return reply(posts.at(-1));
  }));
  URL.createObjectURL = vi.fn(() => "blob:ics");
  URL.revokeObjectURL = vi.fn();
  store = await import("../islands/useReminder");
  remind = await import("./remind");
});
afterEach(() => {
  delete (navigator as any).serviceWorker;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("what the browser can do", () => {
  it("is at rest where everything is there", () => expect(store.supportState()).toBe("rest"));
  it("is unavailable without PushManager (an iPhone's tab), even when notifications are denied", () => {
    vi.stubGlobal("PushManager", undefined);
    delete (window as any).PushManager;
    permission("denied");
    expect(store.supportState()).toBe("unavailable");
  });
  it("is unavailable without a service worker (Firefox's private windows)", () => {
    delete (navigator as any).serviceWorker;
    expect(store.supportState()).toBe("unavailable");
  });
  it("is blocked once denied, and offline without a network", () => {
    online(false);
    expect(store.supportState()).toBe("offline");
    permission("denied");
    expect(store.supportState()).toBe("blocked");
  });
});

describe("setting a reminder", () => {
  it("asks for permission in the call itself, before anything is awaited", async () => {
    const going = remind.setReminder(target, 10);
    expect(log).toEqual(["permission"]);
    await going;
    expect(log).toEqual(["permission", "key", "subscribe", "post"]);
  });

  it("subscribes with the service's key, posts the contract's body and keeps the reminder", async () => {
    const out = await remind.setReminder(target, 15);
    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array(bytes(KEY)) });
    expect(posts).toEqual([{ subscription: { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } }, kind: "depart", operator: "caltrain", trip: "526", stop: "san-francisco", scheduledAt: target.scheduledAt, leadMinutes: 15 }]);
    expect(out).toMatchObject({ state: "set", reminder: { id: "id-526", leadMinutes: 15, endpoint: "https://push.example/1" } });
    expect(JSON.parse(localStorage.getItem("caltrip.reminders")!)).toEqual([(out as any).reminder]);
  });

  it("takes any operator, and keeps one reminder a trip", async () => {
    await remind.setReminder(target, 10);
    await remind.setReminder(other, 30);
    await remind.setReminder(target, 5);
    expect(posts[1]).toMatchObject({ operator: "bart", trip: "R7", stop: "embarcadero", leadMinutes: 30 });
    expect(store.readReminders().map((r) => [r.trip, r.leadMinutes])).toEqual([["R7", 30], ["526", 5]]);
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it("uses an answer the caller already has instead of asking again", async () => {
    await remind.setReminder(target, 10, { permission: Promise.resolve("granted") });
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it.each([["denied", "blocked"], ["default", "rest"]] as const)("permission %s is %s, and nothing is sent", async (answer, state) => {
    expect(await remind.setReminder(target, 10, { permission: Promise.resolve(answer) })).toEqual({ state });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("remakes a subscription made with another key, and posts the other pending reminders to the new one", async () => {
    await remind.setReminder(other, 10);
    const old = (sub = subscription("https://push.example/old", OLD_KEY));
    await remind.setReminder(target, 10);
    expect(old.unsubscribe).toHaveBeenCalledOnce();
    expect(posts.slice(1).map((p) => [p.trip, p.subscription.endpoint])).toEqual([["526", "https://push.example/2"], ["R7", "https://push.example/2"]]);
    expect(store.readReminders().every((r) => r.endpoint === "https://push.example/2")).toBe(true);
  });

  it("counts on none of the old ones when the new subscription can't be had, until they are posted again", async () => {
    await remind.setReminder(other, 10);
    sub = subscription("https://push.example/old", OLD_KEY);
    store.writeReminders(store.readReminders().map((r) => ({ ...r, endpoint: "https://push.example/old" })));
    subscribe.mockRejectedValueOnce(new DOMException("no", "AbortError"));
    expect(await remind.setReminder(target, 10)).toMatchObject({ state: "failed" });
    expect(store.readReminders().map((r) => [r.trip, r.endpoint])).toEqual([["R7", ""]]);
    await remind.setReminder(target, 10);
    expect(store.readReminders().map((r) => [r.trip, r.endpoint])).toEqual([["526", "https://push.example/2"], ["R7", "https://push.example/2"]]);
  });

  it.each([["NotAllowedError", "unavailable"], ["AbortError", "failed"]])("a subscribe that ends in %s is %s", async (name, state) => {
    subscribe.mockRejectedValue(new DOMException("no", name));
    expect(await remind.setReminder(target, 10)).toMatchObject({ state });
    expect(store.readReminders()).toEqual([]);
  });

  it("fails with the service's reason, and is offline when the network went", async () => {
    reply = () => json(422, { error: "past" });
    expect(await remind.setReminder(target, 10)).toEqual({ state: "failed", error: "past" });
    reply = () => { online(false); throw new TypeError("offline"); };
    expect(await remind.setReminder(target, 10)).toEqual({ state: "offline" });
  });

  it("undoes, but not when the service didn't hear it", async () => {
    await remind.setReminder(target, 10);
    const [set] = store.readReminders();
    deleteStatus = 429;
    expect(await remind.removeReminder(set!)).toBe(false);
    expect(store.readReminders()).toHaveLength(1);
    deleteStatus = 204;
    expect(await remind.removeReminder(set!)).toBe(true);
    expect(store.readReminders()).toEqual([]);
    expect(deletes.at(-1)).toMatch(/\/reminders\/id-526$/);
  });
});

describe("a later visit", () => {
  beforeEach(async () => { await remind.setReminder(target, 10); posts = []; });

  it("sends nothing while the subscription is the same", async () => {
    await remind.refreshReminders();
    expect(posts).toEqual([]);
  });
  it("posts pending reminders again when the endpoint has changed", async () => {
    sub = subscription("https://push.example/new");
    await remind.refreshReminders();
    expect(posts).toMatchObject([{ trip: "526", leadMinutes: 10, subscription: { endpoint: "https://push.example/new" } }]);
    expect(store.readReminders()[0]!.endpoint).toBe("https://push.example/new");
  });
  it("marks one the service wouldn't take as not held, and tries it again next time", async () => {
    sub = null;
    reply = () => json(503, { error: "full" });
    await remind.refreshReminders();
    expect(store.readReminders()[0]!.endpoint).toBe("");
    reply = (b) => json(201, receipt(b));
    await remind.refreshReminders();
    expect(store.readReminders()[0]!.endpoint).toBe("https://push.example/2");
  });
  it("marks it too when there can't be a new subscription", async () => {
    sub = null;
    subscribe.mockRejectedValue(new DOMException("no", "AbortError"));
    await remind.refreshReminders();
    expect(store.readReminders()[0]!.endpoint).toBe("");
  });
  it("drops one the service says is over", async () => {
    sub = subscription("https://push.example/new");
    reply = () => json(422, { error: "past" });
    await remind.refreshReminders();
    expect(store.readReminders()).toEqual([]);
  });
  it("leaves one whose train has gone alone", async () => {
    sub = null;
    await remind.refreshReminders({ now: Date.parse(target.scheduledAt) + 15 * 60_000 });
    expect(posts).toEqual([]);
  });

  describe("Undo while they are being posted again", () => {
    /** The next POST is answered when the test says so, with an id for its endpoint as the service makes one. */
    const held = () => {
      const real = fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>;
      let answer!: () => void;
      const gate = new Promise<void>((r) => (answer = r));
      reply = (b) => json(201, { ...receipt(b), id: `new-${b.trip}` });
      vi.stubGlobal("fetch", async (u: string, i?: RequestInit) => { const res = await real(u, i); if (i?.method === "POST") await gate; return res; });
      return answer;
    };
    const ids = () => deletes.map((u) => u.split("/").pop());

    it("removes the new one, not only the one it replaces", async () => {
      sub = subscription("https://push.example/new");
      const answer = held(), [old] = store.readReminders();
      const refreshed = remind.refreshReminders();
      await vi.waitFor(() => expect(posts).toHaveLength(1));
      const removed = remind.removeReminder(old!);
      answer();
      expect(await removed).toBe(true);
      await refreshed;
      expect(ids()).toContain("new-526");
      expect(store.readReminders()).toEqual([]);
    });
    it("doesn't post one that was removed while another was being posted", async () => {
      await remind.setReminder(other, 10);
      posts = [];
      sub = subscription("https://push.example/new");
      const answer = held(), second = store.readReminders().find((r) => r.trip === "R7")!;
      const refreshed = remind.refreshReminders();
      await vi.waitFor(() => expect(posts).toHaveLength(1));
      expect(await remind.removeReminder(second)).toBe(true);
      answer();
      await refreshed;
      expect(posts.map((p) => p.trip)).toEqual(["526"]);
      expect(store.readReminders().map((r) => r.id)).toEqual(["new-526"]);
    });
  });
});

describe("the lead and the device's storage", () => {
  it("defaults to 10, for any operator", () => {
    expect([remind.leadFor("caltrain"), remind.leadFor("bart")]).toEqual([10, 10]);
    remind.LEAD_BY_OPERATOR.bart = 5;
    expect([remind.leadFor("caltrain"), remind.leadFor("bart")]).toEqual([10, 5]);
  });
  it("remembers a changed lead, but not one the service refused", async () => {
    await remind.changeLead(target, 20);
    expect(remind.leadFor("caltrain")).toBe(20);
    expect(localStorage.getItem("caltrip.remind.lead")).toBe("20");
    reply = () => json(422, { error: "past" });
    await remind.changeLead(target, 30);
    expect(remind.leadFor("caltrain")).toBe(20);
  });
  it("ignores a kept lead that isn't one", () => {
    localStorage.setItem("caltrip.remind.lead", "7000");
    expect(remind.leadFor("caltrain")).toBe(10);
  });
  it("offers the leads that still ring", () => {
    expect(remind.leadsThatFit(target.scheduledAt, Date.parse("2026-12-28T18:07:00-08:00"))).toEqual([5, 10]);
  });
  it("removes the old toggle's keys and keeps the lead", async () => {
    localStorage.setItem("caltrip.remind.526", "1");
    localStorage.setItem("caltrip.remind.lead", "15");
    localStorage.setItem("caltrip.savedTrip", "x");
    await remind.setReminder(target, 15);
    expect(Object.keys(localStorage).sort()).toEqual(["caltrip.remind.lead", "caltrip.reminders", "caltrip.savedTrip"]);
  });
  it("reads a damaged list as empty", () => {
    for (const bad of ["{", "null", "7", '[null,{"id":1}]']) {
      localStorage.setItem("caltrip.reminders", bad);
      expect(store.readReminders()).toEqual([]);
    }
  });
  it("works for the visit when storage is blocked", async () => {
    vi.stubGlobal("localStorage", new Proxy({}, { get() { throw new DOMException("denied", "SecurityError"); }, ownKeys() { throw new DOMException("denied", "SecurityError"); } }));
    expect(remind.leadFor("caltrain")).toBe(10);
    expect(await remind.changeLead(target, 20)).toMatchObject({ state: "set" });
    expect(store.readReminders()).toHaveLength(1);
    expect(await remind.removeReminder(store.readReminders()[0]!)).toBe(true);
    expect(store.readReminders()).toEqual([]);
  });
});

describe("the calendar file", () => {
  it("has the timetable's time and the lead's alarm, and says it doesn't follow delays", () => {
    const f = remind.calendarFile(target, 10, NOW);
    expect(f.name).toBe("caltrip-train-526.ics");
    expect(f.text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(f.text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const lines = f.text.replace(/\r\n /g, "").split("\r\n");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lines).toEqual(expect.arrayContaining(["DTSTAMP:20261229T010000Z", "DTSTART:20261229T022000Z", "SUMMARY:Train 526 leaves San Francisco", "TRIGGER:-PT10M", "ACTION:DISPLAY"]));
    expect(lines.find((l) => l.startsWith("DESCRIPTION:This is the timetable time. It doesn't follow delays"))).toBeTruthy();
  });
  it("takes another lead", () => expect(remind.calendarFile(target, 25, NOW).text).toContain("TRIGGER:-PT25M\r\n"));
  it("escapes text and folds at 75 octets without splitting a character", () => {
    const stopName = `Bay; Pier 1, "A\\B"\n${"é日🚆".repeat(30)}`;
    const { text } = remind.calendarFile({ ...target, stopName }, 10, NOW);
    for (const l of text.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(text).not.toContain("\uFFFD");
    expect(text.replace(/\r\n /g, "")).toContain(`LOCATION:Bay\\; Pier 1\\, "A\\\\B"\\n${"é日🚆".repeat(30)}\r\n`);
  });
});

describe("useReminder", () => {
  let got: import("../islands/useReminder").UseReminder;
  let unmount = () => {};
  let show: (t: typeof target | null, o?: Parameters<typeof store.useReminder>[1]) => void;
  async function mount(t: typeof target | null = target, o?: Parameters<typeof store.useReminder>[1]) {
    const { createRoot } = await import("react-dom/client");
    const host = document.createElement("div");
    const root = createRoot(host);
    const Probe = (p: { t: typeof target | null; o?: Parameters<typeof store.useReminder>[1] }) => { got = store.useReminder(p.t, p.o); return null; };
    show = (t, o) => act(() => root.render(createElement(Probe, { t, o })));
    show(t, o);
    unmount = () => act(() => root.unmount());
  }
  const state = () => got.remind?.button.state;
  const becomes = (s: string) => vi.waitFor(() => { act(() => {}); expect(state()).toBe(s); });
  const press = () => act(() => got.remind!.button.onPress());
  afterEach(() => { unmount(); unmount = () => {}; });

  it("asks in the click, then sets, offers Undo and other leads", async () => {
    let answer!: (p: string) => void;
    requestPermission.mockImplementation(() => new Promise((r) => (answer = r)));
    await mount();
    expect(got.remind).toEqual({ button: { state: "rest", at: undefined, onPress: expect.any(Function) }, note: { state: "rest", lead: 0 } });
    press();
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(state()).toBe("asking");
    press(); // asks again
    expect(requestPermission).toHaveBeenCalledTimes(2);
    permission("granted");
    answer("granted");
    await becomes("set");
    expect(got.remind!.button.at).toBe("18:10");
    expect(got.toast).toMatchObject({ message: "Reminder set for 6:10 PM", action: { label: "Undo" } });
    expect(got.remind!.note).toMatchObject({ state: "set", lead: 10, leads: [5, 10, 15, 20, 30], help: expect.stringMatching(/^By the timetable/) });

    act(() => got.remind!.note!.onLeadChange!(20));
    expect(state()).toBe("set");
    await vi.waitFor(() => { act(() => {}); expect(got.remind!.button.at).toBe("18:00"); });

    reply = () => json(502, {});
    act(() => got.remind!.note!.onLeadChange!(5));
    await vi.waitFor(() => { act(() => {}); expect(got.remind!.note!.help).toBe("Couldn't change it. Try again."); });
    expect(got.remind).toMatchObject({ button: { state: "set", at: "18:00" }, note: { lead: 20 } });

    expect(got.toast).toBeNull(); // it named the old time
    press();
    await becomes("rest");
    expect(deletes).toHaveLength(1);

    reply = (b) => json(201, receipt(b));
    press();
    await becomes("set");
    act(() => got.toast!.action!.onClick());
    await becomes("rest");
    expect(got.toast).toBeNull();
    expect(deletes).toHaveLength(2);
  });

  it("reads a kept reminder, and goes to rest when the worker says it rang", async () => {
    await remind.setReminder(target, 10);
    await mount();
    expect(state()).toBe("set");
    act(() => { worker.dispatchEvent(new MessageEvent("message", { data: { type: "caltrip-reminder-fired", id: "id-526" } })); });
    expect(state()).toBe("rest");
    expect(store.readReminders()).toEqual([]);
  });

  it("a tap that finds Now already open is about a Caltrain train: Caltrain is stored, but not when it only rang", async () => {
    localStorage.setItem("caltrip.system", "bart");
    await mount();
    const tell = (data: object) => act(() => { worker.dispatchEvent(new MessageEvent("message", { data: { type: "caltrip-reminder-fired", id: "id-526", ...data } })); });
    tell({});
    expect(localStorage.getItem("caltrip.system")).toBe("bart");
    tell({ tapped: true });
    expect(localStorage.getItem("caltrip.system")).toBe("caltrain");
  });

  it("says when the time counts live values", async () => {
    reply = (b) => json(201, { ...receipt(b), fireAt: "2026-12-29T02:14:00Z", basis: "live" });
    await remind.setReminder(target, 10);
    await mount();
    expect(got.remind).toMatchObject({ button: { state: "set", at: "18:14" }, note: { lead: 10, help: expect.stringMatching(/^6:14 PM counts 511's live times/) } });
  });

  it("is over once the service has dropped it, with no page open to hear it ring", async () => {
    await remind.setReminder(target, 10);
    await remind.setReminder(other, 10);
    vi.setSystemTime(Date.parse("2026-12-28T18:35:00-08:00"));
    await mount();
    expect(state()).toBe("rest");
    expect(store.readReminders().map((r) => r.trip)).toEqual(["R7"]);
  });

  it("can still be removed after the time it was set for: a later delay moves the ring, and the service has it", async () => {
    await remind.setReminder(target, 10);
    await mount();
    act(() => { vi.advanceTimersByTime(75 * 60_000); }); // 6:15, and nothing has rung
    expect(got.remind!.button).toMatchObject({ state: "set", at: "18:10" });
    press();
    await becomes("rest");
    expect(deletes).toHaveLength(1);
    expect(store.readReminders()).toEqual([]);
  });

  it.each(["as the service said", "without the service's word"])("goes to rest while the page is open when the service drops it, 15 min after the departure (%s)", async (how) => {
    await remind.setReminder(target, 10);
    if (how !== "as the service said") localStorage.setItem("caltrip.reminders", JSON.stringify(store.readReminders().map(({ fireAt: _, expiresAt: __, ...r }) => r)));
    await mount();
    act(() => { vi.advanceTimersByTime(94 * 60_000); });
    expect(got.remind!.button).toMatchObject({ state: "set", at: "18:10" });
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(state()).toBe("rest");
    expect(store.readReminders()).toEqual([]);
  });

  it("keeps the list until it knows the service's clock", async () => {
    await remind.setReminder(target, 10);
    vi.setSystemTime(NOW + 100 * 60_000); // this device is 100 minutes fast
    await mount(target, { clockKnown: false });
    expect(store.readReminders()).toHaveLength(1);
    show(target, { clockKnown: true, offsetMs: -100 * 60_000 });
    expect(state()).toBe("set");
  });

  it("knows at once when it was opened from the notification", async () => {
    await remind.setReminder(target, 10);
    history.replaceState(null, "", "/?x=1#rang=id-526");
    await mount();
    expect(state()).toBe("rest");
    expect(store.readReminders()).toEqual([]);
    expect(location.search + location.hash).toBe("?x=1");
    history.replaceState(null, "", "/");
  });

  describe("a step that never ends", () => {
    const never = () => new Promise<never>(() => {});

    it("a prompt that is ignored: the button comes back, and a late yes still counts", async () => {
      let answer!: (p: string) => void;
      requestPermission.mockImplementation(() => new Promise((r) => (answer = r)));
      await mount();
      press();
      await act(async () => { await vi.dynamicImportSettled(); });
      act(() => { vi.advanceTimersByTime(20_000); });
      expect(state()).toBe("rest");
      permission("granted");
      answer("granted");
      await becomes("set");
      expect(posts).toHaveLength(1);
    });

    it("the card moves to the next train: its button works, and the old prompt's yes sets nothing", async () => {
      const answers: ((p: string) => void)[] = [];
      requestPermission.mockImplementation(() => new Promise((r) => answers.push(r)));
      await mount();
      press();
      expect(state()).toBe("asking");
      show(other);
      expect(state()).toBe("rest");
      press();
      expect(requestPermission).toHaveBeenCalledTimes(2);
      permission("granted");
      answers.forEach((a) => a("granted"));
      await becomes("set");
      expect(posts.map((p) => p.trip)).toEqual(["R7"]);
    });

    it("one being saved for the last train doesn't hold up this one, or write over it", async () => {
      permission("granted");
      subscribe.mockImplementationOnce(never);
      await mount();
      press();
      expect(state()).toBe("saving");
      await vi.waitFor(() => expect(subscribe).toHaveBeenCalledOnce());
      show(other);
      expect(state()).toBe("rest");
      press();
      await becomes("set");
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(state()).toBe("set");
      show(target);
      expect(state()).toBe("rest");
    });

    it("the scheduled time passes: the prompt is given up", async () => {
      requestPermission.mockImplementation(never);
      vi.setSystemTime(Date.parse(target.scheduledAt) - 5_000);
      await mount();
      press();
      expect(state()).toBe("asking");
      act(() => { vi.advanceTimersByTime(5_000); });
      expect(state()).toBe("rest");
      press();
      expect(requestPermission).toHaveBeenCalledTimes(2);
    });

    const hangs = (part: string) => {
      const real = fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>;
      vi.stubGlobal("fetch", (u: string, i?: RequestInit) => (u.endsWith(part) ? new Promise((_, no) => i!.signal!.addEventListener("abort", () => no(i!.signal!.reason))) : real(u, i)));
    };
    it.each([
      ["the key", () => hangs("/push/key")],
      ["the worker", () => { (worker as any).ready = never(); }],
      ["subscribe", () => { subscribe.mockImplementation(never); }],
      ["unsubscribe", () => { sub = subscription("https://push.example/old", OLD_KEY); sub.unsubscribe.mockImplementation(never); }],
      ["the POST", () => hangs("/reminders")],
    ])("%s: fails after its deadline, with Try again", async (_, hang) => {
      hang();
      permission("granted");
      await mount();
      press();
      expect(state()).toBe("saving");
      // Up to the deadline it goes on; the steps before the one that hangs take no time.
      await act(async () => { await vi.waitFor(() => {}); await vi.advanceTimersByTimeAsync(9_000); });
      expect(state()).toBe("saving");
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      await becomes("failed");
      expect(got.remind!.note!.onRetry).toBeTypeOf("function");
    });

    it("a subscribe that settles after its deadline changes nothing", async () => {
      let late!: (s: unknown) => void;
      subscribe.mockImplementationOnce(() => new Promise((r) => (late = r)));
      permission("granted");
      await mount();
      press();
      await vi.waitFor(() => expect(subscribe).toHaveBeenCalledOnce());
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      await becomes("failed");
      act(() => got.remind!.note!.onRetry!());
      await becomes("set");
      await act(async () => { late(subscription("https://push.example/late")); await vi.advanceTimersByTimeAsync(0); });
      expect(state()).toBe("set");
      expect(posts).toHaveLength(1);
    });
  });

  it("a cancelled train, by the service: says so, with nothing else to press", async () => {
    reply = () => json(422, { error: "cancelled" });
    await mount();
    press();
    await becomes("failed");
    const said = got.remind!.note!;
    expect(said.help).toBe("511 reports Train 526 cancelled at San Francisco, so there is nothing to remind you of.");
    expect(said).toEqual({ state: "failed", lead: 10, help: said.help });
    expect(store.readReminders()).toEqual([]);
  });

  it("a cancelled train, by the page: the same words at once, and a press does nothing", async () => {
    await mount(target, { cancelled: true });
    expect(got.remind).toMatchObject({ button: { state: "unavailable" }, note: { state: "unavailable", help: expect.stringContaining("Train 526 cancelled") } });
    press();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(state()).toBe("unavailable");
  });

  it.each(["live", "timetable"])("a replayed recording is labelled (%s)", async (basis) => {
    reply = (b) => json(201, { ...receipt(b), basis, illustrative: true });
    await remind.setReminder(target, 10);
    await mount();
    expect(got.remind!.note!.help).toContain("a replayed 511 recording (illustrative)");
    expect(got.remind!.note!.help).not.toContain("live times");
  });

  it("denied: blocked, with the calendar file once pressed", async () => {
    permission("denied");
    await mount();
    expect(state()).toBe("blocked");
    expect(got.remind!.note).toEqual({ state: "blocked", lead: 0 });
    press();
    await vi.waitFor(() => { act(() => {}); expect(got.remind!.note).toMatchObject({ state: "blocked", lead: 10, calendarHref: "blob:ics", calendarDownload: "caltrip-train-526.ics", help: expect.stringContaining("blocked") }); });
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("too late for the lead: says so, with the leads that fit", async () => {
    vi.setSystemTime(Date.parse("2026-12-28T18:13:30-08:00"));
    reply = (b) => (b.leadMinutes > 5 ? json(422, { error: "past" }) : json(201, receipt(b)));
    await mount();
    press();
    await becomes("failed");
    expect(got.remind!.note).toMatchObject({ lead: 10, leads: [5], help: "It leaves in 6 min, too soon for a 10 min reminder." });
    expect(got.remind!.note!.calendarHref).toBeUndefined();
    act(() => got.remind!.note!.onLeadChange!(5));
    await becomes("set");
  });

  it("failed: offers a retry and the calendar file; offline: can't be pressed, and comes back", async () => {
    reply = () => json(502, {});
    await mount();
    press();
    await becomes("failed");
    await vi.waitFor(() => { act(() => {}); expect(got.remind!.note).toMatchObject({ onRetry: expect.any(Function), calendarHref: "blob:ics" }); });
    reply = (b) => json(201, receipt(b));
    act(() => got.remind!.note!.onRetry!());
    await becomes("set");
    press();
    await becomes("rest");
    const net = online(false);
    act(() => { dispatchEvent(new Event("offline")); });
    expect(state()).toBe("offline");
    const before = posts.length;
    press();
    expect(posts).toHaveLength(before);
    net.mockReturnValue(true);
    act(() => { dispatchEvent(new Event("online")); });
    expect(state()).toBe("rest");
  });

  it("has nothing to pass without a target", async () => {
    await mount(null);
    expect(got.remind).toBeUndefined();
  });
});
