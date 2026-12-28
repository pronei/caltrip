// Remind me on Now (docs/screens/now.md › The hero, docs/roadmap/remind-me.md). The live service is answered for at live.test,
// and the browser's push subscription is a stub: no push service is contacted. The rest is real: the page, its
// permission state, the built service worker, the notification it shows and the file it saves.
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

// Playwright's default headless shell answers "denied" for notifications whatever is granted; the full build, which
// `playwright install chromium` brings too, has the real permission and can show a notification.
test.use({ channel: "chromium" });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
/** A made-up key of the right shape: 65 bytes, the first 0x04. */
const KEY = Buffer.from([4, ...Array.from({ length: 64 }, (_, i) => i)]).toString("base64url");
const ENDPOINT = "https://push.test/a-made-up-subscription";
const ID = "e2eReminder0123456789_";

const button = (page: Page) => page.locator("main").getByRole("button", { name: /remind|notifications|setting|offline|couldn't/i }).first();

/** Now at EVENING with the live service's reminder routes answered; `posts` and `deletes` are what it was sent. */
async function open(page: Page) {
  const posts: unknown[] = [], deletes: string[] = [];
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  const headers = { "access-control-allow-origin": "*" };
  await page.route(`${LIVE}/push/key`, (r) => r.fulfill({ status: 200, headers, json: { key: KEY } }));
  await page.route(`${LIVE}/reminders`, (r) => {
    const body = r.request().postDataJSON() as { scheduledAt: string; leadMinutes: number };
    posts.push(body);
    const at = Date.parse(body.scheduledAt);
    return r.fulfill({ status: 201, headers, json: { id: ID, fireAt: new Date(at - body.leadMinutes * 60_000).toISOString(), basis: "timetable", expiresAt: new Date(at + 15 * 60_000).toISOString() } });
  });
  await page.route(`${LIVE}/reminders/*`, (r) => { deletes.push(new URL(r.request().url()).pathname); return r.fulfill({ status: 204, headers }); });
  await page.addInitScript(({ endpoint }) => {
    let sub: object | null = null;
    PushManager.prototype.getSubscription = async () => sub as PushSubscription | null;
    PushManager.prototype.subscribe = async (options) => (sub = {
      endpoint, options, unsubscribe: async () => { sub = null; return true; },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "test-p256dh", auth: "test-auth" } }),
    }) as unknown as PushSubscription;
  }, { endpoint: ENDPOINT });
  await page.goto("/");
  await expect(page.getByText("Leaves in").first()).toBeVisible();
  return { posts, deletes };
}

test("a reminder is posted, rings from the service worker, and the button goes back to rest", { tag: "@core" }, async ({ page, context, baseURL }) => {
  await context.grantPermissions(["notifications"], { origin: new URL(baseURL!).origin });
  const { posts } = await open(page);
  await expect(button(page)).toHaveText(/Remind me/);
  const place = () => button(page).evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round); });
  const before = await place();
  await button(page).click();

  // The hero's own train, from the committed timetable: read off the card, so a new timetable doesn't break this.
  const card = page.locator("main section").filter({ has: page.getByRole("heading", { level: 1 }) }).first();
  const train = /Train (\d+)/.exec(await card.innerText())![1]!;
  await expect(button(page)).toHaveText(/Reminder · \d+:\d\d PM/);
  expect(posts).toEqual([{
    subscription: { endpoint: ENDPOINT, keys: { p256dh: "test-p256dh", auth: "test-auth" } },
    kind: "depart", operator: "caltrain", trip: train, stop: "san-francisco", scheduledAt: expect.stringMatching(/^2026-12-01T\d\d:\d\d:00-08:00$/), leadMinutes: 10,
  }]);
  const { scheduledAt } = posts[0] as { scheduledAt: string };
  const [h, m] = new Date(Date.parse(scheduledAt) - 10 * 60_000).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }).split(/[: ]/);
  const rings = `${h}:${m} PM`;
  await expect(button(page)).toHaveText(new RegExp(`Reminder · ${rings}`));
  await expect(button(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Reminder set for ${rings}`)).toBeVisible();
  await expect(page.getByText("Rings 10 min before it leaves")).toBeVisible();

  // The card grows under the button; the button and what is above it stay where they were.
  expect(await place()).toEqual(before);

  // Reduced motion (the suite's default): nothing in the hero is moving.
  expect(await card.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  // The push, delivered by the browser to the built worker as a push service's would be.
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((done) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { const r = e.registrations.find((x) => !x.isDeleted); if (r) done(r.registrationId); }));
  await cdp.send("ServiceWorker.enable");
  // What the worker shows is read off its own call. Headless Chromium can drop a shown notification from its store
  // within seconds when several browsers run at once, so getNotifications() afterwards is sometimes empty.
  await page.evaluate(async () => void (await navigator.serviceWorker.ready));
  const [worker] = context.serviceWorkers();
  await worker!.evaluate(() => {
    const w = self as unknown as { registration: ServiceWorkerRegistration; shown: unknown[] };
    const show = w.registration.showNotification.bind(w.registration);
    w.shown = [];
    w.registration.showNotification = (title, o) => show(title, o).then(() => void w.shown.push({ title, body: o?.body, tag: o?.tag, data: o?.data }));
  });
  const payload = { v: 1, id: ID, title: `Train ${train} leaves soon (test)`, body: "Made up for the test.", tag: `caltrip-r-${ID}`, url: "/" };
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(page.url()).origin, registrationId: await registered, data: JSON.stringify(payload) });

  const shown = () => worker!.evaluate(() => (self as unknown as { shown: unknown[] }).shown);
  await expect.poll(shown).toEqual([{ title: payload.title, body: payload.body, tag: payload.tag, data: { url: "/", id: ID } }]);
  await expect(button(page)).toHaveText(/Remind me/);
  await expect(button(page)).not.toHaveAttribute("aria-pressed");
});

test("with notifications denied, the button says so and offers the calendar file", { tag: "@core" }, async ({ page, context }) => {
  await context.grantPermissions([]); // the browser refuses every permission not in the list
  const { posts } = await open(page);
  await expect(button(page)).toHaveText(/Notifications are off/);
  await button(page).click();
  await expect(page.getByText(/Notifications are blocked for this site/)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Add to calendar" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^caltrip-train-\d+\.ics$/);
  const file = await readFile(await download.path(), "utf8");
  expect(file).toContain("TRIGGER:-PT10M\r\n");
  expect(file).toMatch(/DTSTART:20261202T\d{6}Z\r\n/);
  expect(posts).toEqual([]);
});

test("Undo and another lead reach the service", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["notifications"], { origin: new URL(baseURL!).origin });
  const { posts, deletes } = await open(page);
  await button(page).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(button(page)).toHaveText(/Remind me/);
  expect(deletes).toEqual([`/reminders/${ID}`]);
  await button(page).click();
  await expect(page.getByText(/^Reminder set for/)).toBeVisible();
  await page.getByRole("button", { name: /^Change/ }).click();
  await page.getByRole("radio", { name: "5 min", exact: true }).click(); // checked once the service has taken it
  await expect(page.getByText("Rings 5 min before it leaves")).toBeVisible();
  expect(posts).toMatchObject([{ leadMinutes: 10 }, { leadMinutes: 10 }, { leadMinutes: 5 }]);
  await button(page).click();
  await expect(button(page)).toHaveText(/Remind me/);
  expect(deletes).toHaveLength(2);
});
