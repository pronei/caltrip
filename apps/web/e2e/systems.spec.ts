// The six systems on Now (WP35): the choice kept on the device and where `/` sends a rider for it, the region line and
// the chips, the phone's button and sheet, and each other system's page with its live line. Built with PUBLIC_E2E=1
// PUBLIC_LIVE_URL=http://live.test (`pnpm build:e2e`).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const NAMES = ["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"];
const HREFS_ON_BART = ["/?system=caltrain", "/systems/bart/", "/systems/vta/", "/systems/muni/", "/systems/ferry/", "/systems/rail/"];

const stored = (page: Page) => page.evaluate(() => localStorage.getItem("caltrip.system"));
/** Puts a choice on the device before the first page, and only then: a page's own later choice isn't undone. */
const choose = (page: Page, id: string) => page.addInitScript((v) => {
  if (sessionStorage.getItem("chosen")) return;
  sessionStorage.setItem("chosen", "1");
  localStorage.setItem("caltrip.system", v);
}, id);
const picker = (page: Page) => page.getByRole("navigation", { name: "Transit system" });
const at = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; };
const liveLine = (page: Page) => page.locator("[data-system-live]");

test.beforeEach(async ({ page }) => { await routeLive(page); });

test.describe("the stored choice", () => {
  test("with BART stored, / goes to BART's page", { tag: "@core" }, async ({ page }) => {
    await choose(page, "bart");
    await page.goto("/");
    await expect(page).toHaveURL(/\/systems\/bart\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("BART");
  });
  for (const bad of ["sfmta", "caltrain ", "{}", "../plan", "caltrain"]) {
    test(`a stored ${JSON.stringify(bad)} sends nobody anywhere: / stays`, async ({ page }) => {
      await choose(page, bad);
      await page.goto("/");
      await expect(picker(page).first()).toBeAttached();
      expect(at(page)).toBe("/");
    });
  }
  // "#rang=" is what a tap on a reminder opens: the rider's Caltrain trip. The page then takes it out of the address
  // (islands/useReminder.ts), so it also stores Caltrain, or a reload would go to BART.
  for (const [q, after] of [["?trip=none", "bart"], ["?at=2026-12-28T10:00:00-08:00", "bart"], ["#rang=id-526", "caltrain"]]) {
    test(`with BART stored, /${q} stays`, async ({ page }) => {
      await choose(page, "bart");
      await page.goto(`/${q}`);
      await expect(picker(page).first()).toBeAttached();
      expect(new URL(page.url()).pathname).toBe("/");
      expect(await stored(page)).toBe(after);
    });
  }
  for (const size of [PHONE, DESKTOP]) {
    test(`at ${size.width}, on Caltrain's page with BART stored, choosing Caltrain stays with Caltrain`, async ({ page }) => {
      await page.setViewportSize(size);
      await choose(page, "bart");
      await page.goto("/?trip=none");
      if (size === PHONE) {
        await expect(page.locator('astro-island[component-url*="SystemSheet"]:not([ssr])')).toHaveCount(1, { timeout: 20_000 });
        await page.getByRole("button", { name: /choose a transit system/ }).click();
      }
      await page.getByRole("navigation", { name: "Transit system" }).getByRole("link", { name: /^Caltrain/ }).click();
      await expect(page).toHaveURL(/\/\?system=caltrain$/);
      expect(await stored(page)).toBe("caltrain");
    });
  }
  test("/?system=caltrain stores Caltrain and stays, and so does / after it", async ({ page }) => {
    await choose(page, "bart");
    await page.goto("/?system=caltrain");
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await stored(page)).toBe("caltrain");
    await page.goto("/");
    await expect(picker(page).first()).toBeAttached();
    expect(at(page)).toBe("/");
  });
  test("a system's page stores it", async ({ page }) => {
    await page.goto("/systems/vta/");
    expect(await stored(page)).toBe("vta");
  });
  test("storage that throws leaves / alone", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => { Storage.prototype.getItem = () => { throw new DOMException("blocked", "SecurityError"); }; });
    await page.goto("/");
    await expect(picker(page).first()).toBeAttached();
    expect(at(page)).toBe("/");
    expect(errors).toEqual([]);
  });
});

test.describe("the bar", () => {
  test("at 1440 it says the region and offers six systems, in order", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/systems/bart/");
    await expect(page.getByText("Bay Area", { exact: true })).toBeVisible();
    await expect(page.getByText("Los Angeles and San Diego come next.")).toBeVisible();
    const links = picker(page).getByRole("link");
    await expect(links).toHaveText(NAMES);
    expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")))).toEqual(HREFS_ON_BART);
    await expect(picker(page).locator('[aria-current="page"]')).toHaveText(["BART"]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("button", { name: /choose a transit system/ })).toBeHidden();
  });

  test("at 390 one button opens the sheet, and Escape gives focus back", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/systems/bart/");
    await expect(picker(page)).toBeHidden();
    await expect(page.locator('astro-island[component-url*="SystemSheet"]:not([ssr])')).toHaveCount(1, { timeout: 20_000 });
    const button = page.getByRole("button", { name: "BART Bay Area · 1 of 6 systems, choose a transit system", exact: true });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Transit system" });
    await expect(sheet).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(sheet.getByRole("link")).toHaveCount(6);
    await expect(sheet.locator('[aria-current="page"]')).toContainText("Showing");
    await expect(sheet.getByText("Coming next")).toBeVisible();
    await expect(sheet.getByText("Los Angeles and San Diego. Caltrip covers the Bay Area for now.")).toBeVisible();
    // The keyboard alone: from Close through the six rows, each one's focus ring drawn.
    await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
    for (const name of NAMES) {
      await page.keyboard.press("Tab");
      const row = sheet.getByRole("link", { name: new RegExp(`^${name}`) });
      await expect(row).toBeFocused();
      expect(await row.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
    await button.press("Enter");
    await sheet.getByRole("link", { name: /^Muni Metro/ }).press("Enter");
    await expect(page).toHaveURL(/\/systems\/muni\/$/);
  });

  test.describe("without script", () => {
    test.use({ javaScriptEnabled: false });
    test("at 390 the six links are on the page, and the button that needs script is not", async ({ page }) => {
      await page.setViewportSize(PHONE);
      await page.goto("/systems/bart/");
      await expect(picker(page)).toBeVisible();
      await expect(picker(page).getByRole("link")).toHaveText(NAMES);
      await expect(page.getByRole("button", { name: /choose a transit system/ })).toBeHidden();
      await expect(page.getByText("Getting live data…")).toBeHidden();
    });
  });
});

/** A network view with 38 BART trains, and a quiet ferry row. Test data, answered by routeLive. */
const header = (asOf: Date) => ({ schema: 1, source: "511", asOf: asOf.toISOString(), stale: false, generatedAt: asOf.toISOString() });
const network = (asOf = EVENING) => ({
  ...header(asOf), everySeconds: 60, vehicles: [],
  systems: [
    { system: "bart", feed: "bart", positions: "estimated", asOf: asOf.toISOString(), stale: false, vehicles: 38, everySeconds: 60 },
    { system: "ferry", feed: "511", positions: "reported", asOf: asOf.toISOString(), stale: false, vehicles: 0, everySeconds: 60 },
  ],
});
async function observeShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number }[]) w.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const shifted = (page: Page) => page.evaluate(() => (window as unknown as { __shift: number }).__shift);

/**
 * The live service with streams that stay open, as the real one's do: routeLive's end after their snapshot, which to the
 * client is a lost connection. `streams` answers every topic but `network` with 503.
 */
let streams: Server;
let view: unknown;
test.beforeAll(async () => {
  streams = createServer((req, res) => {
    const cors = { "access-control-allow-origin": "*" };
    if (!req.url!.endsWith("/network")) return void res.writeHead(503, cors).end();
    if (req.url!.startsWith("/now/")) return void res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(view));
    res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(`retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\nevent: heartbeat\ndata: {}\n\n`);
  });
  await new Promise<void>((done) => streams.listen(0, "127.0.0.1", done));
});
test.afterAll(() => { streams.closeAllConnections(); streams.close(); });
async function connected(page: Page, v: unknown) {
  view = v;
  const base = `http://127.0.0.1:${(streams.address() as AddressInfo).port}`;
  await page.route(`${LIVE}/**`, (route) => route.continue({ url: base + new URL(route.request().url()).pathname }));
}

test.describe("a system's page", () => {
  for (const [id, name, facts, lines] of [
    ["bart", "BART", /^\d+ lines · \d+ stations$/, "BART lines"],
    ["vta", "VTA light rail", /^\d+ lines · \d+ stations$/, "VTA light rail lines"],
    ["muni", "Muni Metro", /^\d+ lines · \d+ stops$/, "Muni Metro lines"],
    ["ferry", "Ferries", /^\d+ routes · \d+ terminals$/, "Ferry routes"],
    ["rail", "Regional rail", /^\d+ lines · \d+ stations$/, "Regional rail lines"],
  ] as const) {
    test(`${id} has a page with one h1, its facts and as many lines as they count`, async ({ page }) => {
      expect((await page.goto(`/systems/${id}/`))!.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText([name]);
      const said = page.locator("main").getByText(facts);
      await expect(said).toHaveCount(1);
      const n = Number(/^\d+/.exec((await said.textContent())!)![0]);
      await expect(page.getByRole("list", { name: lines, exact: true }).getByRole("listitem")).toHaveCount(n);
    });
  }

  test("BART's page says what Caltrip doesn't have, and where to go", async ({ page }) => {
    await page.goto("/systems/bart/");
    const main = page.locator("main");
    await expect(main.getByRole("link", { name: "The live map" })).toHaveAttribute("href", "/map/");
    await expect(main.getByRole("link", { name: "Every line, stop by stop" })).toHaveAttribute("href", "/map/lines/");
    await expect(main.getByText("Caltrip has no departure times, fares or saved trips for BART yet. Plan, Timetable and Stations cover Caltrain.")).toBeVisible();
    await expect(page.locator(".site-header").getByRole("link", { name: "Now" })).toHaveAttribute("aria-current", "page");
  });

  for (const size of [{ width: 320, height: 640 }, PHONE, DESKTOP]) {
    test(`at ${size.width} the live line is the map's words, without its switch, and moves nothing`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.clock.install({ time: EVENING });
      await observeShifts(page);
      await connected(page, network());
      await page.goto("/systems/bart/");
      await expect(liveLine(page)).toHaveText("38 trains · estimated from BART’s stop times");
      await expect(page.getByText("On ·")).toHaveCount(0);
      expect(await shifted(page)).toBe(0);
    });
  }
  for (const width of [390, 1440]) {
    test(`at ${width} a count whose connection was lost says it is not current, and moves nothing`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.clock.install({ time: EVENING });
      await observeShifts(page);
      await routeLive(page, { network: network() });
      await page.goto("/systems/bart/");
      await expect(liveLine(page)).toHaveText("38 trains · estimated from BART’s stop times · not current");
      expect(await shifted(page)).toBe(0);
    });
  }
  test("a quiet system's line starts its own sentence", async ({ page }) => {
    await page.clock.install({ time: EVENING });
    await connected(page, network());
    await page.goto("/systems/ferry/");
    await expect(liveLine(page)).toHaveText("No positions from 511 right now");
  });
  test("a view more than ten minutes old isn't drawn as now", async ({ page }) => {
    await page.clock.install({ time: EVENING });
    await routeLive(page, { network: network(new Date(EVENING.getTime() - 11 * 60_000)) });
    await page.goto("/systems/bart/");
    await expect(liveLine(page)).toHaveText("Live data is more than 10 minutes old");
  });
  test("with a service that doesn't answer the line says so, and nothing moves when it does", async ({ page }) => {
    await observeShifts(page);
    await page.goto("/systems/bart/");
    await expect(liveLine(page)).toHaveText("Live data hasn’t reached the page yet", { timeout: 20_000 });
    expect(await shifted(page)).toBe(0);
  });
  test("with a service that has no network view there is no live data, and the line says that", async ({ page }) => {
    await page.route(`${LIVE}/**`, (route) => route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "test: no such topic" }));
    await page.goto("/systems/bart/");
    await expect(liveLine(page)).toHaveText("No live data right now", { timeout: 20_000 });
  });
});

test.describe("Now", () => {
  test("carries the bar with Caltrain current", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await expect(picker(page).locator('[aria-current="page"]')).toHaveText(["Caltrain"]);
    await expect(picker(page).getByRole("link").first()).toHaveAttribute("href", "/?system=caltrain");
  });
  test("from BART's page the Caltrain chip goes home and is remembered", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/systems/bart/");
    await picker(page).getByRole("link", { name: "Caltrain" }).click();
    await expect(page).toHaveURL(/\/\?system=caltrain$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("San Francisco");
    expect(await stored(page)).toBe("caltrain");
  });
  test("with BART stored, Ride's way back lands on Caltrain's Now", async ({ page }) => {
    await choose(page, "bart");
    await page.goto("/ride/526/");
    await page.locator("main").getByRole("link", { name: "Now" }).click();
    await expect(page).toHaveURL(/\/\?system=caltrain$/);
    expect(await stored(page)).toBe("caltrain");
  });
  test("the 404's way to Now says Caltrain too", async ({ page }) => {
    await page.goto("/no-such-page/");
    await expect(page.locator("main").getByRole("link", { name: "Now" })).toHaveAttribute("href", "/?system=caltrain");
  });
});
