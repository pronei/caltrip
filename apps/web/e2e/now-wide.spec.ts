// Now from 960px (WP34): the trip and the next trains are one card, the line at a glance spans the row under it, and the
// board is headed by the hero's train. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const DESKTOP = { width: 1440, height: 900 };
/** A Wednesday at 10:00 in the morning, Pacific. */
const MORNING = new Date("2026-12-09T18:00:00Z");
const hero = (p: Page) => p.locator(".trip"), board = (p: Page) => p.locator('[aria-labelledby="desk-board"]'), line = (p: Page) => p.locator('[aria-labelledby="desk-line"]');
const rows = (p: Page) => board(p).locator("li[data-carry]");
const heading = (p: Page) => p.locator("#desk-board");
const heroTrain = async (p: Page) => (await hero(p).getByText(/^Train \d+$/).first().innerText()).replace("Train ", "");
const part = (p: Page, name: string) => hero(p).locator(`[data-part="${name}"]`);
const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;

async function open(page: Page, path = "/", size = DESKTOP) {
  await page.setViewportSize(size);
  await page.clock.install({ time: MORNING });
  await page.goto(path);
}

/** The card is one row, the line spans the row under it, and the line starts in the first screen. */
async function oneRow(page: Page) {
  const [h, b, l] = await Promise.all([hero(page), board(page), line(page)].map(box));
  expect(Math.abs(h!.y - b!.y)).toBeLessThanOrEqual(1);
  expect(b!.x).toBeGreaterThan(h!.x + h!.width - 1);
  expect(Math.abs(l!.x - h!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(l!.x + l!.width - (b!.x + b!.width))).toBeLessThanOrEqual(1);
  expect(l!.y).toBeGreaterThan(Math.max(h!.y + h!.height, b!.y + b!.height));
  expect(l!.y).toBeLessThan(900);
}

test.describe("Now from 960px", () => {
  test("at 1440 the trip and the next trains are one row, and the strip spans both", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await expect(rows(page)).toHaveCount(4);
    await oneRow(page);
  });

  test("the board is headed by the hero's train and never lists it", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await expect(rows(page)).toHaveCount(4);
    const n = await heroTrain(page);
    await expect(heading(page)).toHaveText(`After the ${n}`);
    await expect(board(page)).toContainText("San Francisco, southbound");
    for (const row of await rows(page).all()) expect((await row.innerText()).split("\n").map((x) => x.trim())).not.toContain(n);
  });

  test("a hero later than the next train doesn't head the board", async ({ page }) => {
    const asOf = new Date(MORNING.getTime() - 20_000).toISOString();
    await routeLive(page, { "station/san-francisco": { source: "511", stale: false, asOf, station: "san-francisco", alerts: [], departures: [
      { train: "122", service: "local", direction: "sb", destination: "san-jose-diridon", departs: "10:25", scheduledAt: "2026-12-09T10:25:00-08:00", expectedAt: "2026-12-09T11:05:00-08:00", delayMinutes: 40, status: "scheduled", provenance: "live" },
    ] } });
    await open(page);
    await expect(hero(page)).toContainText("40");
    await expect(rows(page).first()).toContainText("124");
    await expect(heading(page)).toHaveText("Next trains · San Francisco southbound");
  });

  test("with script on, the no-script markup isn't printed on the page", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await expect(rows(page)).toHaveCount(4);
    expect(await page.locator("main").innerText()).not.toMatch(/<\/?[a-z]+[ >]|needs script/);
  });

  test("the card's two links are 44px to touch", async ({ page }) => {
    await open(page);
    for (const name of [/^All departures at/, "Open the live map"]) expect((await box(page.getByRole("link", { name }))).height).toBeGreaterThanOrEqual(44);
  });

  test("there is no Plan a trip card", async ({ page }) => {
    await open(page);
    await expect(rows(page)).toHaveCount(4);
    await expect(page.getByRole("heading", { name: "Plan a trip" })).toHaveCount(0);
  });

  // The default pair, the longest names (the title wraps), and the stacked arrangement, whose hero is the tallest.
  for (const [what, width, pair] of [["", 1440, null], [" for a long pair", 1440, { from: "south-san-francisco", to: "san-jose-diridon" }], [" at 1000", 1000, null]] as const)
  test(`the strip does not move while the page hydrates and 511 answers${what}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { ...DESKTOP, width }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    if (pair) await page.addInitScript((v) => localStorage.setItem("caltrip.savedTrip", v), JSON.stringify(pair));
    const from = pair?.from ?? "san-francisco";
    await page.addInitScript(() => {
      const w = window as unknown as { __line: { value: number; all: string[] }[] };
      w.__line = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] }[]) {
          const els = (e.sources ?? []).map((x) => (x.node instanceof Element ? x.node : x.node?.parentElement)).filter((x): x is Element => Boolean(x));
          if (!e.hadRecentInput && els.some((x) => x.closest('[aria-labelledby="desk-line"]') || x.querySelector('[aria-labelledby="desk-line"]'))) w.__line.push({ value: e.value, all: els.map((x) => x.outerHTML.slice(0, 80)) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.clock.install({ time: EVENING });
    const asOf = new Date(EVENING.getTime() - 20_000).toISOString();
    await routeLive(page, {
      [`station/${from}`]: { source: "511", stale: false, asOf, station: from, departures: [], alerts: [] },
      alerts: { source: "511", stale: false, asOf, alerts: [] },
    });
    await page.goto("/");
    const before = await box(line(page)); // the server's HTML, or soon after
    await expect(rows(page)).toHaveCount(4);
    await expect(page.locator('a[href="/alerts"]', { hasText: "Your route" })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    expect((await box(line(page))).y).toBe(before.y);
    expect(await page.evaluate(() => (window as unknown as { __line: unknown[] }).__line)).toEqual([]);
    await ctx.close();
  });

  test("a pair saved in the empty form reaches the board without a reload", async ({ page }) => {
    await open(page, "/?trip=none");
    await expect(page.getByRole("heading", { name: "Save the trip you ride most" })).toBeVisible();
    await expect(rows(page)).toHaveCount(4);
    await expect(heading(page)).toHaveText("Next trains · San Francisco southbound");
    await oneRow(page);
    for (const [label, name] of [["From", "Millbrae"], ["To", "Tamien"]] as const) {
      await page.getByRole("button", { name: new RegExp(`^${label} `) }).click();
      await page.getByRole("combobox", { name: "Find a station" }).fill(name);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: `${label} ${name}` })).toBeVisible();
    }
    await page.getByRole("button", { name: "Save this trip" }).click();
    await expect(heading(page)).toHaveText(/^After the \d+$/);
    await expect(heading(page)).toHaveText(`After the ${await heroTrain(page)}`);
    await expect(board(page)).toContainText("Millbrae, southbound");
  });

  for (const size of [DESKTOP, { width: 390, height: 844 }])
  test(`at ${size.width} the empty form's fields are wide enough for their stations' names`, async ({ page }) => {
    await open(page, "/?trip=none", size);
    for (const label of ["From", "To"]) {
      const field = page.getByRole("button", { name: new RegExp(`^${label} `) });
      await expect(field).toBeVisible();
      expect((await box(field)).width).toBeGreaterThan(110);
    }
  });

  test("with ?at= the board is on the hero's clock", async ({ page }) => {
    await open(page, `/?at=${encodeURIComponent("2026-12-28T10:00:00-08:00")}`);
    await expect(rows(page)).toHaveCount(4);
    expect(await heroTrain(page)).toBe("122");
    await expect(heading(page)).toHaveText("After the 122");
    await expect(rows(page).first()).toContainText("124");
  });

  test("a late-night notice sits in the left pane", async ({ page }) => {
    await open(page, `/?at=${encodeURIComponent("2026-12-28T23:55:00-08:00")}`);
    await expect(hero(page).getByText(/last train/i).first()).toBeVisible();
    await oneRow(page);
  });

  test("at 1440 the hero's two times share a row", async ({ page }) => {
    await open(page);
    await expect(part(page, "from")).toBeVisible();
    const [from, to] = [await box(part(page, "from")), await box(part(page, "to"))];
    expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(2);
    expect(to.x).toBeGreaterThanOrEqual(from.x + from.width - 1);
  });

  test("with the stops open, when it leaves stays beside their button", async ({ page }) => {
    await open(page);
    await expect(rows(page)).toHaveCount(4);
    const before = (await box(part(page, "leaves").getByText(/^Leaves in/))).y;
    await part(page, "stops").getByRole("button").click();
    await expect(part(page, "stops").getByRole("listitem").first()).toBeVisible();
    expect((await box(part(page, "leaves").getByText(/^Leaves in/))).y).toBe(before);
  });

  test("at 960 a long pair wraps and nothing overflows", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("caltrip.savedTrip", JSON.stringify({ from: "south-san-francisco", to: "san-jose-diridon" })));
    await open(page, "/", { width: 960, height: 900 });
    await expect(rows(page)).toHaveCount(4);
    const [from, to] = [await box(part(page, "from")), await box(part(page, "to"))];
    expect(to.y).toBeGreaterThan(from.y + from.height - 1);
    for (const pane of [hero(page), board(page), line(page)]) expect(await pane.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(960);
  });

  test("at 390 there is no board and no strip", async ({ page }) => {
    await open(page, "/", { width: 390, height: 844 });
    await expect(part(page, "from")).toBeVisible();
    await expect(board(page)).toBeHidden();
    await expect(line(page)).toBeHidden();
    const [from, to] = [await box(part(page, "from")), await box(part(page, "to"))];
    expect(to.y).toBeGreaterThan(from.y + from.height - 1);
  });
});

test.describe("Now from 960px without script", () => {
  test.use({ javaScriptEnabled: false, viewport: DESKTOP });
  test("the whole day is in the card, and the line's note spans the row under it", async ({ page }) => {
    await page.goto("/");
    await expect(hero(page).getByRole("heading", { name: "San Francisco to Palo Alto" })).toBeVisible();
    const [h, l] = [await box(hero(page)), await box(page.locator('[aria-labelledby="desk-line-nojs"]'))];
    expect(l.y).toBeGreaterThan(h.y + h.height);
    expect(l.width).toBeGreaterThan(h.width * 1.5);
    await expect(page.locator('[aria-labelledby="desk-board"]')).toBeHidden();
  });
});
