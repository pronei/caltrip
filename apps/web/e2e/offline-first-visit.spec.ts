// The first visit's chunks are kept for offline use even when the rider leaves at once (#140). A page's islands load
// more chunks after hydration (Now's hero loads `hero.*.js` a moment after `load`), and only the worker's
// `caltrip-keep` hand-off from the page names what was loaded before the worker took control. The page sends it when
// the worker is ready and again 4 s later; leave sooner and the second never goes, so a chunk that finished between the
// two was never cached and Now, opened offline, said it couldn't load the timetable (seen once in about ten runs).
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { routeLive } from "./live";

const PHONE = { width: 390, height: 844 };

/** The chunks of Now that load after hydration, which no page lists when it asks the worker to keep what it loaded. */
const LATE = /\/_astro\/(hero|trips|pair|alerts|clock)\./;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function firstVisitThenLeaveAtOnce(context: BrowserContext, page: Page, then: string) {
  // A real network is slower than localhost, and so is the worker's install: on a first visit the page can request a
  // late chunk before the worker takes control (then the worker never sees the request), and have it finish after
  // the page's first `caltrip-keep`. Recreate that order: the worker's install fetch takes 400 ms, so the page isn't
  // controlled until after the late chunks are requested, and they take 1.5 s to arrive, after the first `keep`.
  await context.route("**/timetable/", async (route) => { await sleep(400); await route.continue(); });
  await page.route(LATE, async (route) => { await sleep(1500); await route.continue(); });
  const late = page.waitForResponse((r) => LATE.test(r.url()) && r.ok());
  await page.goto("/");
  await late;
  // Leave straight away: the second `keep`, 4 s after the first, is never sent.
  await page.unroute(LATE);
  await context.unroute("**/timetable/");
  await page.goto(then);
}

test.describe("first visit, then offline (#140)", () => {
  /** Opens Now on a first visit the rider leaves at once, then goes offline and opens Now again. */
  async function nowOffline(browser: Browser, { handOff }: { handOff: boolean }) {
    const context = await browser.newContext({ viewport: PHONE, reducedMotion: "reduce" });
    const page = await context.newPage();
    await routeLive(page);
    // Without the page's list the worker has only what it can find itself.
    if (!handOff) await page.addInitScript(() => { ServiceWorker.prototype.postMessage = () => {}; });
    await firstVisitThenLeaveAtOnce(context, page, "/plan/");
    // Plan has used its timetable, as in the issue's steps; the worker controls the page by now.
    await expect(page.locator("main")).toContainText(/Train \d+/);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    const failed: string[] = [];
    page.on("requestfailed", (r) => { if (r.url().includes("/_astro/")) failed.push(r.url().split("/").pop()!); });
    await page.goto("/");
    await expect(page.locator("main")).toContainText(/San Francisco/);
    // Now's islands read what they need from the kept files: no chunk missing, no "can't load".
    await page.waitForTimeout(1500);
    expect(failed, "chunks that could not be loaded offline").toEqual([]);
    await expect(page.getByText(/Can't load the timetable/)).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: /Finding your trip/ })).toHaveCount(0);
    await context.close();
  }

  test("Now opened offline has the chunks it loaded on a first visit the rider left at once", { tag: "@core" }, async ({ browser }) => {
    await nowOffline(browser, { handOff: true });
  });
  test("and when the page's own list of what it loaded never reaches the worker", { tag: "@core" }, async ({ browser }) => {
    await nowOffline(browser, { handOff: false });
  });
});
