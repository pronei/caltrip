// Plan's second pass (#142, #145, #147, #148, #149, #150): what the island does, in a production build, with the clock
// set to a weekday evening and 511's views answered by Playwright (`routeLive`). Build with PUBLIC_E2E=1
// PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The pure parts (#141, #143, #146, and #150's sentence) are in
// `test/plan.test.ts`.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

// The service worker would answer the schedule files itself, out of `page.route`'s reach.
test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

const list = (page: Page) => page.locator('section[aria-labelledby="plan-options"] > ol > li');
const foot = (page: Page) => page.locator("main").getByText(/Times are the published timetable|aren't available for these trains/);

type Shown = { train: number; departs: string; scheduledAt: string; minutes: number };
/** "6:20 PM" on EVENING's day to the ISO instant 511's views carry (December is Pacific Standard Time). */
const instant = (clock: string) => {
  const [, h, m, ap] = /(\d+):(\d\d) ([AP]M)/.exec(clock)!;
  const hh = (Number(h) % 12) + (ap === "PM" ? 12 : 0);
  return `2026-12-01T${String(hh).padStart(2, "0")}:${m}:00-08:00`;
};
/** The rows as the page shows them: train, departure, its scheduled instant, and the ride in minutes. */
async function shown(page: Page): Promise<Shown[]> {
  const texts = await list(page).locator(":scope > details > summary").allTextContents();
  return texts.map((t) => {
    const [, train, departs] = /Train (\d+)Departs (\d+:\d\d [AP]M)/.exec(t)!;
    return { train: Number(train), departs: departs!, scheduledAt: instant(departs!), minutes: Number(/(\d+) min/.exec(t)![1]) };
  });
}
/**
 * 511's views on streams that stay open (`routeLive` answers one snapshot and ends the response, which the client takes
 * as a dropped stream and marks stale; a stale trip view says nothing of where the train is). A server on a free port
 * of this machine; Playwright sends the page's requests for the live service to it.
 */
const servers: Server[] = [];
test.afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });
async function serveLive(page: Page, views: Record<string, unknown>) {
  const server = createServer((req, res) => {
    const m = /^\/(sse|now)\/(.+)$/.exec(new URL(req.url!, "http://x").pathname);
    const view = m ? views[decodeURIComponent(m[2]!)] : undefined;
    const cors = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (!m || !view) return res.writeHead(503, cors).end("test: no live view");
    if (m[1] === "now") return res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(view));
    res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(`id: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\n`);
    // A heartbeat without a clock: the stream is alive, and the page keeps its own (installed) clock.
    const beat = setInterval(() => res.write("event: heartbeat\ndata: {}\n\n"), 10_000);
    req.on("close", () => clearInterval(beat));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  const port = (server.address() as AddressInfo).port;
  await page.route(`${LIVE}/**`, (route) => {
    const u = new URL(route.request().url());
    return route.continue({ url: `http://127.0.0.1:${port}${u.pathname}${u.search}` });
  });
}
/** The page at EVENING (or `at`) with 511's views as given (none: no live service), once its rows are there. */
async function open(page: Page, path = "/plan/", views: Record<string, unknown> = {}, at = EVENING.getTime()) {
  await page.clock.install({ time: at });
  if (Object.keys(views).length) await serveLive(page, views);
  else await routeLive(page);
  await page.goto(path);
  await expect(list(page).first()).toBeVisible({ timeout: 20_000 });
}
/** The same page's rows with no live service: what a test builds its 511 views from. */
async function rowsAt(browser: import("@playwright/test").Browser, path: string, at = EVENING.getTime()) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await open(page, path, {}, at);
  const out = await shown(page);
  await ctx.close();
  return out;
}
/** axe (WCAG 2.2 A/AA) over the page as it is, in both themes; with PLAN_SHOTS=<dir>, a full-page screenshot of each. */
async function check(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`), `${name} ${scheme}`).toEqual([]);
    if (process.env.PLAN_SHOTS) await page.screenshot({ path: `${process.env.PLAN_SHOTS}/${name}-${page.viewportSize()!.width}-${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: null });
}
const header = { source: "511", stale: false, asOf: EVENING.toISOString() };
const stationView = (station: string, departures: object[] = []) => ({ ...header, station, departures, alerts: [] });
const departure = (r: Shown, more: object = {}) => ({ train: r.train, service: "local", direction: "sb", departs: "", scheduledAt: r.scheduledAt, status: "scheduled", provenance: "live", ...more });

test("a slow schedule file for a pair the rider has left doesn't replace the rows of the pair they're on (#142)", { tag: "@core" }, async ({ page }) => {
  await open(page);
  // Palo Alto's file takes three seconds; San Francisco's is already here.
  await page.route("**/schedule/palo-alto.json", async (route) => { await new Promise((r) => setTimeout(r, 3_000)); await route.continue(); });
  const swap = page.getByRole("button", { name: "Swap origin and destination" });
  await swap.click();
  await swap.click();
  await expect(page.getByRole("heading", { name: "Trains to Palo Alto", exact: true })).toBeVisible();
  await page.waitForResponse("**/schedule/palo-alto.json");
  await page.waitForTimeout(500);
  // Still San Francisco's southbound trains (even numbers), not Palo Alto's northbound ones.
  await expect(page.getByRole("heading", { name: "Trains to Palo Alto", exact: true })).toBeVisible();
  const trains = (await shown(page)).map((r) => r.train);
  expect(trains.length).toBeGreaterThan(0);
  expect(trains.every((n) => n % 2 === 0), `trains ${trains.join(", ")}`).toBe(true);
});

test("the foot counts the open row's 511 trip view: it never says live data isn't there under 511's word of where the train is (#145)", { tag: "@core" }, async ({ page, browser }) => {
  const path = "/plan/?from=millbrae&to=san-jose-diridon";
  const [first] = await rowsAt(browser, path);
  // 511 matches none of Millbrae's departures, but the first train's own trip says it has left San Francisco.
  const trip = {
    ...header, train: first!.train, service: "local", direction: "sb", serviceDate: "2026-12-01", runsToday: true, status: "running", position: null, alerts: [],
    stops: [
      { stationId: "san-francisco", departs: "", scheduledAt: new Date(Date.parse(first!.scheduledAt) - 25 * 60_000).toISOString(), status: "departed", provenance: "live" },
      { stationId: "millbrae", departs: "", scheduledAt: first!.scheduledAt, status: "upcoming", provenance: "live" },
      { stationId: "san-jose-diridon", departs: "", scheduledAt: new Date(Date.parse(first!.scheduledAt) + 50 * 60_000).toISOString(), status: "upcoming", provenance: "live" },
    ],
  };
  await open(page, path, { "station/millbrae": stationView("millbrae"), [`trip/${first!.train}`]: trip });
  await expect(foot(page)).toHaveText(/aren't available/);
  await list(page).first().locator("summary").click();
  await expect(list(page).first().getByText("1 stop away")).toBeVisible();
  await expect(foot(page)).toHaveText(new RegExp(`^Times are the published timetable, except where the ${first!.train} is now, which is from 511\\.$`));
  // The age is beside the label's button, not in it.
  const label = page.locator("main").getByRole("button", { name: "Live. Where this data comes from" });
  await expect(label).toBeVisible();
  await expect(label.locator("..")).toContainText(/ · \d+ s ago$/);
  await check(page, "where-from-511");
});

test("the late stub on the last train is as long as its delay, whatever time it arrives (#147)", { tag: "@core" }, async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const rows = await rowsAt(browser, "/plan/");
  // The row that gets in last: 35 minutes late is past any half hour the axis would otherwise end on.
  const last = rows.reduce((a, b) => (Date.parse(b.scheduledAt) + b.minutes * 60_000 >= Date.parse(a.scheduledAt) + a.minutes * 60_000 ? b : a));
  const view = stationView("san-francisco", [departure(last, { delayMinutes: 35, expectedAt: new Date(Date.parse(last.scheduledAt) + 35 * 60_000).toISOString() })]);
  await open(page, "/plan/", { "station/san-francisco": view });
  const li = list(page).nth(rows.indexOf(last));
  await expect(li.locator("summary")).toContainText("+35");
  const [bar, stub] = await li.locator("summary > span:last-child > span").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  // Both are drawn on the same scale: the stub is 35 minutes to the bar's ride.
  expect(stub, `bar ${bar}px, stub ${stub}px`).toBeGreaterThan(0);
  expect(stub! / bar!).toBeCloseTo(35 / last.minutes, 1);
  await check(page, "late-stub");
});

test.describe("a pair that isn't the default (#148)", () => {
  const path = "/plan/?from=millbrae&to=san-jose-diridon";

  test("the page names no fare and no station of the default pair before it knows the pair", { tag: "@core" }, async ({ page }) => {
    // The HTML is the same for every address; outside the station bar it says nothing that belongs to one pair.
    const html = await (await page.request.get(path)).text();
    expect(html).not.toMatch(/tap on at San Francisco|tap off at Palo Alto|Loading trains from|Trains to Palo Alto/);
  });

  /** Layout shift while the page loads at 390x844, CPU six times slower, until its rows are there and a moment after. */
  async function shifts(page: Page, at: string) {
    await page.clock.install({ time: EVENING.getTime() });
    await routeLive(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: { value: number; nodes: string[] }[] };
      w.__shifts = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node?: Node }[] }[]) {
          if (!e.hadRecentInput) w.__shifts.push({ value: e.value, nodes: e.sources.map((x) => (x.node as Element | undefined)?.outerHTML?.slice(0, 80) ?? "?") });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(at);
    await expect(list(page).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1_500);
    const all = await page.evaluate(() => (window as unknown as { __shifts: { value: number; nodes: string[] }[] }).__shifts);
    return { cls: all.reduce((a, s) => a + s.value, 0), all };
  }

  test("nothing moves that doesn't move for the default pair, with the CPU six times slower", { tag: "@core" }, async ({ browser }) => {
    const run = async (at: string) => {
      const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const out = await shifts(await ctx.newPage(), at);
      await ctx.close();
      return out;
    };
    const other = await run(path), usual = await run("/plan/");
    test.info().annotations.push({ type: "cls", description: `${path}: ${other.cls.toFixed(4)}; /plan/: ${usual.cls.toFixed(4)}` });
    // The station bar grows when its pickers hydrate, on every pair (another package's, and about to change): the
    // default pair's run measures it. A pair from the address adds nothing of its own (the Cadence heading's second
    // line, when the destination's name is long, is 0.0004).
    expect(other.cls - usual.cls, JSON.stringify(other.all, null, 1)).toBeLessThan(0.001);
    expect(other.cls).toBeLessThan(0.01);
  });
});

test("a pair change closes the open row's trip stream (#149)", { tag: "@core" }, async ({ page, browser }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __es: { url: string; closed: boolean }[]; EventSource: typeof EventSource };
    w.__es = [];
    const Base = w.EventSource;
    w.EventSource = class extends Base {
      rec: { url: string; closed: boolean };
      constructor(url: string | URL, init?: EventSourceInit) { super(url, init); this.rec = { url: String(url), closed: false }; w.__es.push(this.rec); }
      close() { this.rec.closed = true; super.close(); }
    };
  });
  const [first] = await rowsAt(browser, "/plan/");
  const trip = { ...header, train: first!.train, service: "local", direction: "sb", runsToday: true, status: "scheduled", position: null, alerts: [], stops: [] };
  await open(page, "/plan/", { [`trip/${first!.train}`]: trip });
  const openTrips = () => page.evaluate(() => (window as unknown as { __es: { url: string; closed: boolean }[] }).__es.filter((e) => e.url.includes("/sse/trip/") && !e.closed).map((e) => e.url));
  await list(page).first().locator("summary").click();
  await expect.poll(openTrips).toHaveLength(1);
  // There and back: the same trains again, every row closed, and no stream for any of them.
  const swap = page.getByRole("button", { name: "Swap origin and destination" });
  await swap.click();
  await expect(page.getByRole("heading", { name: "Trains to San Francisco", exact: true })).toBeVisible();
  await swap.click();
  await expect(page.getByRole("heading", { name: "Trains to Palo Alto", exact: true })).toBeVisible();
  await expect(list(page).first()).toBeVisible();
  expect(await list(page).locator("details[open]").count()).toBe(0);
  await page.waitForTimeout(500);
  expect(await openTrips()).toEqual([]);
});

test("when the focused row leaves the list, focus moves to the next row and the page says why, once (#150)", { tag: "@core" }, async ({ page, browser }) => {
  const [first, second] = await rowsAt(browser, "/plan/");
  // A minute before the first train is due.
  const at = Date.parse(first!.scheduledAt) - 60_000;
  await open(page, "/plan/", {}, at);
  const summary = list(page).first().locator("summary");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(list(page).first().locator("details")).toHaveAttribute("open", "");
  // Its time passes: the minute tick drops it.
  await page.clock.fastForward(2 * 60_000);
  await expect(list(page).first()).toContainText(`Train ${second!.train}`);
  const focused = await page.evaluate(() => ({ tag: document.activeElement?.tagName, text: document.activeElement?.textContent ?? "" }));
  expect(focused.tag).toBe("SUMMARY");
  expect(focused.text).toContain(`Train ${second!.train}`);
  const status = page.getByRole("status").filter({ hasText: `The ${first!.train}` });
  await expect(status).toHaveText(`The ${first!.train}'s departure time has passed, so it's no longer listed.`);
  await expect(status).toHaveCount(1);
  await check(page, "focus-moved");
});
