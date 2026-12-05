// Alerts that say how old they are, and arrive without moving anything (#158, #157, #135, #131). Build with
// PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job): Playwright answers for the live service. Every view
// here is test data in the service's shapes, labelled `source: "511"` because a built site drops replays; the alert's
// words are the evening recording's elevator alert (services/live/testdata/evening).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE } from "./live";

const T = EVENING.getTime();
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000;

const elevator = {
  id: "CT_smt", severity: "minor", title: "Accessibility: Northbound elevator out of service at San Mateo Station.", body: "Use the southbound elevator.",
  affects: { stationIds: ["san-mateo"], trainNumbers: [], routeIds: [], elevators: [{ id: "SMT-01-NB", stationId: "san-mateo", name: "San Mateo Northbound" }] },
  startsAt: iso(T - 24 * 60 * MIN), provenance: "live",
};
const header = (asOf: number | null, stale = false) => ({ source: "511", stale, asOf: asOf === null ? null : iso(asOf) });
const station = (id: string, extra: Record<string, unknown> = {}) => ({ ...header(T - 20_000), station: id, departures: [], alerts: [], ...extra });

/*
 * The live service, with streams that stay open as the real one's do (a stream that ends after its snapshot is a lost
 * connection, and the client rightly calls everything stale): a local server the tests' `live.test` requests are sent
 * on to. Each page registers its views by topic ("alerts", "station/san-francisco"), each answered after `delays[topic]`
 * ms; anything else is 503. Heartbeats carry no clock, so the page keeps the evening `page.clock` gives it.
 */
type ViewSet = { views: Record<string, unknown>; delays: Record<string, number> };
const sets = new Map<string, ViewSet>();
let server: Server;
let base = "";
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const [, token = "", kind, ...rest] = new URL(req.url ?? "/", "http://x").pathname.split("/");
    const set = sets.get(token), topic = decodeURIComponent(rest.join("/"));
    const view = set?.views[topic];
    if (set?.delays[topic]) await new Promise((r) => setTimeout(r, set.delays[topic]));
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "x-last-event-id", "x-last-event-id": "1" };
    if (!view) return void res.writeHead(503, cors).end("test: no live service");
    if (kind === "now") return void res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(view));
    res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(`retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\nevent: heartbeat\ndata: {}\n\n`);
    const beat = setInterval(() => res.write("event: heartbeat\ndata: {}\n\n"), 15_000);
    req.on("close", () => clearInterval(beat));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});

let pages = 0;
async function serve(page: Page, views: Record<string, unknown>, delays: Record<string, number> = {}) {
  const token = `p${++pages}`;
  sets.set(token, { views, delays });
  await page.route(`${LIVE}/**`, (route) => {
    const u = new URL(route.request().url());
    return route.continue({ url: `${base}/${token}${u.pathname}${u.search}` });
  });
}

/** A page at the evening moment with the live service answering `views`, on a phone. */
async function open(browser: import("@playwright/test").Browser, path: string, views: Record<string, unknown>, init?: () => void) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: T });
  if (init) await page.addInitScript(init);
  await serve(page, views);
  await page.goto(path);
  return { page, close: () => ctx.close() };
}

test.describe("a view's alerts say how old they are (#158)", () => {
  const smt = (extra: Record<string, unknown>) => ({ "station/san-mateo": station("san-mateo", { alerts: [elevator], ...extra }) });
  const notice = (page: Page) => page.getByRole("list", { name: "Notices" }).getByRole("link");

  test("Station: a current board with a two-hour-old alerts copy says so on the notice", async ({ browser }) => {
    const { page, close } = await open(browser, "/stations/san-mateo/", smt({ alertsAsOf: iso(T - 125 * MIN), alertsStale: true }));
    await expect(notice(page)).toContainText("Elevator at San Mateo, northbound · From 511 · Stale · 125 min · All alerts", { timeout: 20_000 });
    await close();
  });

  test("Station: current alerts say only where they came from", async ({ browser }) => {
    const { page, close } = await open(browser, "/stations/san-mateo/", smt({ alertsAsOf: iso(T - MIN), alertsStale: false }));
    await expect(notice(page)).toContainText("Elevator at San Mateo, northbound · From 511 · All alerts", { timeout: 20_000 });
    await close();
  });

  test("Station: a service without the new fields claims no age (until it deploys)", async ({ browser }) => {
    const { page, close } = await open(browser, "/stations/san-mateo/", smt({}));
    await expect(notice(page)).toContainText("Elevator at San Mateo, northbound · From 511 · All alerts", { timeout: 20_000 });
    await expect(notice(page)).not.toContainText("Stale");
    await close();
  });

  test("Ride: the train's alert card says its copy is old", async ({ browser }) => {
    const trip = {
      ...header(T - 20_000), train: "151", service: "local", direction: "nb", runsToday: true, status: "scheduled", stops: [], position: null,
      alerts: [elevator], alertsAsOf: iso(T - 125 * MIN), alertsStale: true,
    };
    const { page, close } = await open(browser, "/ride/151/", { "trip/151": trip });
    const card = page.locator("#ride-alerts li").first();
    await expect(card).toContainText("Elevator at San Mateo, northbound · From 511 · Stale · 125 min", { timeout: 20_000 });
    await close();
  });
});

const strip = (page: Page) => page.locator('a[href="/alerts"]', { hasText: "Your route" });

test.describe("Now's strip from an old copy of the alerts (#157)", () => {
  const sf = { "station/san-francisco": station("san-francisco") };
  const mark = (page: Page) => strip(page).locator("span").first();

  test("the service says the alerts feed is late: no OK mark, and how old", async ({ browser }) => {
    const { page, close } = await open(browser, "/", { ...sf, alerts: { ...header(T - 125 * MIN, true), alerts: [] } });
    await expect(strip(page)).toContainText("Your route: no alerts from 511", { timeout: 20_000 });
    await expect(strip(page)).toContainText("Stale · 125 min");
    await expect(mark(page)).toHaveClass(/_unknown_/);
    await close();
  });

  test("the service can't be reached: this device's copy, with its age", async ({ browser }) => {
    const copy = { view: { ...header(T - 125 * MIN), alerts: [] }, savedAt: T - 120 * MIN, offsetMs: null };
    const { page, close } = await open(browser, "/", sf, new Function(`localStorage.setItem("caltrip.live.alerts", ${JSON.stringify(JSON.stringify(copy))})`) as () => void);
    await expect(strip(page)).toContainText("Stale · 125 min · this device's last copy", { timeout: 20_000 });
    await expect(mark(page)).toHaveClass(/_unknown_/);
    await close();
  });

  test("current alerts keep the OK mark and say nothing about age", async ({ browser }) => {
    const { page, close } = await open(browser, "/", { ...sf, alerts: { ...header(T - MIN), alerts: [] } });
    await expect(strip(page)).toContainText("Your route: no alerts from 511", { timeout: 20_000 });
    await expect(strip(page)).not.toContainText("Stale");
    await expect(mark(page)).toHaveClass(/_ok_/);
    await close();
  });
});
