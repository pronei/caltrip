// The page's clock is the service's (#196): a device whose clock is wrong counts down from the right moment once the
// live service's heartbeat has measured it. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { expect, test, type Browser } from "@playwright/test";
import { EVENING, LIVE } from "./live";

const FIVE_MIN = 5 * 60_000;
/** Palo Alto's live view with no departures of its own: the board's times are the timetable's, counted from "now". */
const STATION = { source: "511", stale: false, asOf: EVENING.toISOString(), station: "palo-alto", departures: [], alerts: [] };

/** The station board's rows, as the rider reads them, on a device whose clock says `deviceAt` while the service's says EVENING. */
async function board(browser: Browser, deviceAt: number) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: deviceAt });
  const started = Date.now();
  await page.route(`${LIVE}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (path !== "/sse/station/palo-alto" && path !== "/now/station/palo-alto") return route.fulfill({ status: 503, body: "test: no live service" });
    if (path.startsWith("/now/")) return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(STATION) });
    const now = new Date(EVENING.getTime() + (Date.now() - started)).toISOString();
    return route.fulfill({
      status: 200,
      headers: { ...headers, "cache-control": "no-cache" },
      contentType: "text/event-stream",
      body: `retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(STATION)}\n\nevent: heartbeat\ndata: ${JSON.stringify({ now })}\n\n`,
    });
  });
  await page.goto("/stations/palo-alto/");
  const rows = page.locator('[role="tabpanel"]:not([hidden]) li');
  await expect(rows.filter({ hasText: /in \d+ min/ }).first()).toBeVisible({ timeout: 20_000 });
  // The same moment on the service's clock in both runs: 20 s after EVENING.
  await page.clock.pauseAt(deviceAt + 20_000);
  await page.clock.runFor(16_000);
  const out = (await rows.allInnerTexts()).slice(0, 6).map((t) => t.replace(/\s+/g, " ").trim());
  await ctx.close();
  return out;
}

test("a device five minutes fast shows the same countdowns as one that's right (#196)", { tag: "@core" }, async ({ browser }) => {
  const right = await board(browser, EVENING.getTime());
  const fast = await board(browser, EVENING.getTime() + FIVE_MIN);
  expect(right.length).toBeGreaterThan(1);
  expect(right.some((r) => /in \d+ min/.test(r))).toBe(true);
  expect(fast).toEqual(right);
});
