// Reminders in the service worker: a push always shows a notification, open pages hear that it rang, and a tap opens
// the site and nothing else. The generated worker runs here against stubs; no push service is involved.
import { describe, expect, it, vi } from "vitest";
import { GET } from "../src/pages/sw.js.ts";

const ORIGIN = "https://caltrip.test";
const source = await GET().text();
const payload = { v: 1, id: "r1", title: "Train 526 leaves at 6:24 PM", body: "In about 10 min from San Francisco.", tag: "caltrip-r-r1", url: "/" };

const page = (path: string, origin = ORIGIN) => {
  const c = { url: origin + path, postMessage: vi.fn(), focus: vi.fn(async () => c), navigate: vi.fn(async (_: string) => c) };
  return c;
};
function worker(pages: ReturnType<typeof page>[] = []) {
  const handlers: Record<string, (e: any) => void> = {};
  const showNotification = vi.fn(async (_title: string, _options: any) => {}), openWindow = vi.fn(async (_: string) => null);
  const matchAll = vi.fn(async (_?: object) => pages);
  const self = { addEventListener: (t: string, f: any) => (handlers[t] = f), registration: { showNotification }, clients: { matchAll, openWindow } };
  new Function("self", "caches", "fetch", "location", source)(self, {}, () => Promise.reject(new TypeError("offline")), { origin: ORIGIN });
  const run = async (type: string, event: object) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    expect(waits).toHaveLength(1);
    await Promise.all(waits);
  };
  return {
    showNotification, openWindow, matchAll,
    push: (data: unknown) => run("push", { data }),
    tap: async (data: unknown) => { const close = vi.fn(); await run("notificationclick", { notification: { data, close } }); expect(close).toHaveBeenCalledOnce(); },
  };
}

describe("a push", () => {
  it("shows the service's words as they are, then tells the open pages", async () => {
    const tab = page("/");
    const sw = worker([tab]);
    await sw.push({ json: () => payload });
    expect(sw.showNotification).toHaveBeenCalledExactlyOnceWith(payload.title, { body: payload.body, tag: payload.tag, icon: "/icon-192.png", data: { url: "/", id: "r1" } });
    expect(tab.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "caltrip-reminder-fired", id: "r1" });
    expect(sw.matchAll).toHaveBeenCalledWith({ includeUncontrolled: true, type: "window" });
    expect(sw.showNotification.mock.invocationCallOrder[0]).toBeLessThan(tab.postMessage.mock.invocationCallOrder[0]!);
  });

  it.each([
    ["no data", null],
    ["text that isn't JSON", { json: () => JSON.parse("hello") }],
    ["JSON that isn't an object", { json: () => null }],
    ["fields of the wrong kind", { json: () => ({ title: 5, body: null, tag: {}, url: 1, id: 2 }) }],
  ])("still shows a notification for %s", async (_, data) => {
    const tab = page("/");
    const sw = worker([tab]);
    await sw.push(data);
    expect(sw.showNotification).toHaveBeenCalledExactlyOnceWith("Caltrip reminder", { body: "Open Caltrip for the current times.", tag: "caltrip-r", icon: "/icon-192.png", data: { url: "/", id: "" } });
    expect(tab.postMessage).not.toHaveBeenCalled();
  });
});

describe("a tap on it", () => {
  it("opens a window when none is open", async () => {
    const sw = worker([page("/", "https://elsewhere.test")]);
    await sw.tap({ url: "/ride/526/", id: "r1" });
    expect(sw.openWindow).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/ride/526/#rang=r1`);
  });

  it("focuses an open one and takes it there", async () => {
    const tab = page("/plan/");
    const sw = worker([tab]);
    await sw.tap({ url: "/", id: "r1" });
    expect(tab.focus).toHaveBeenCalledOnce();
    expect(tab.navigate).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/#rang=r1`);
    expect(sw.openWindow).not.toHaveBeenCalled();
  });

  it("prefers the window already there, and doesn't reload it", async () => {
    const plan = page("/plan/"), now = page("/");
    await worker([plan, now]).tap({ url: "/", id: "r1" });
    expect(now.focus).toHaveBeenCalledOnce();
    expect(now.navigate).not.toHaveBeenCalled();
    expect(now.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "caltrip-reminder-fired", id: "r1", tapped: true });
    expect(plan.focus).not.toHaveBeenCalled();
  });

  it("opens another when the window can't be navigated", async () => {
    const tab = page("/plan/");
    tab.navigate.mockRejectedValue(new TypeError("not controlled"));
    const sw = worker([tab]);
    await sw.tap({ url: "/", id: "r1" });
    expect(sw.openWindow).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/#rang=r1`);
  });

  it.each(["https://evil.test/", "//evil.test/x", "javascript:alert(1)", `blob:${ORIGIN}/x`, "http://[", undefined])("goes to Now for %s", async (url) => {
    const sw = worker();
    await sw.tap(url === undefined ? undefined : { url });
    expect(sw.openWindow).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/`);
  });
});
