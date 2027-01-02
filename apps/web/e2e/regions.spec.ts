// Regions (WP40): Sacramento's home at /sac/, unlisted as it ships; and, in the build that lists it (dist-listed/), the
// switch on the home bar and in the phone's sheet, the region's name in the header, and the region kept on the device.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sac from "@caltrip/data/generated/sac/network.json" with { type: "json" };
import { routeLive } from "./live";
import { serve } from "./served";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const KEY = "caltrip.region";
const sacrt = sac.systems[0]!;

const kept = (page: Page, key = KEY) => page.evaluate((k) => localStorage.getItem(k), key);
/** Puts a choice on the device before the first page, and only then: a page's own later choice isn't undone. */
const choose = (page: Page, values: Record<string, string>) => page.addInitScript((v) => {
  if (sessionStorage.getItem("chosen")) return;
  sessionStorage.setItem("chosen", "1");
  for (const [k, x] of Object.entries(v)) localStorage.setItem(k, x);
}, values);
const tabs = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("link");
const hrefs = (page: Page) => tabs(page).evaluateAll((all) => all.map((a) => `${a.textContent} ${a.getAttribute("href")}`));
const header = (page: Page) => page.locator(".site-header");
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);

test.beforeEach(async ({ page }) => { await routeLive(page); });

test.describe("as it ships: Sacramento unlisted", () => {
  for (const size of [PHONE, DESKTOP]) {
    test(`/sac/ at ${size.width} is SacRT's page, with what Caltrip has for it`, { tag: "@core" }, async ({ page }) => {
      await page.setViewportSize(size);
      expect((await page.goto("/sac/"))!.status()).toBe(200);
      await expect(page).toHaveTitle("Caltrip · SacRT light rail · Sacramento");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(["SacRT light rail"]);
      const main = page.locator("main");
      await expect(main.getByText("Sacramento", { exact: true })).toBeVisible();
      await expect(main.getByText(`${sacrt.lines.length} lines · ${sacrt.stations.length} stations`, { exact: true })).toBeVisible();
      const lines = main.getByRole("list", { name: "SacRT light rail lines" }).getByRole("listitem");
      await expect(lines).toHaveCount(sacrt.lines.length);
      await expect(lines.first()).toContainText(/^Blue .+ to .+/);
      await expect(main.getByRole("link", { name: "Every station, with its departures" })).toHaveAttribute("href", "/sac/stations/");
      await expect(main.getByRole("link", { name: "The map" })).toHaveAttribute("href", "/sac/map/");
      await expect(main.getByText("Caltrip has no live data, fares or trip planning for SacRT yet.")).toBeVisible();
      await expect(main.getByText(/^Lines, stations and times: Sacramento Regional Transit’s published schedule, for .+ to .+, 20\d\d\.$/)).toBeVisible();
      await expect(page.getByText("No live data right now")).toHaveCount(0);
      // One system and one region to choose from: no chips, no button, no sheet.
      await expect(page.getByRole("navigation", { name: "Transit system" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /choose a/ })).toHaveCount(0);
    });
  }

  test("/sac/ has the screens Sacramento has, inside its prefix, and nothing that is Caltrain's", async ({ page }) => {
    await page.goto("/sac/");
    expect(await hrefs(page)).toEqual(["Now /sac/", "Stations /sac/stations/", "Map /sac/map/"]);
    await expect(header(page).getByRole("link", { name: "Caltrip, home" })).toHaveAttribute("href", "/sac/");
    await expect(header(page).getByRole("link", { name: /^Search/ })).toHaveAttribute("href", "/sac/stations#station-search");
    await expect(page.getByText("Caltrip is an unofficial prototype, not affiliated with SacRT.")).toBeVisible();
  });

  test("it asks not to be indexed, keeps nothing, and no Bay page names it", { tag: "@core" }, async ({ page }) => {
    await page.goto("/sac/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    expect(await kept(page)).toBeNull();
    expect(await kept(page, "caltrip.system")).toBeNull();
    for (const path of ["/", "/stations/", "/systems/bart/", "/plan/"]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
      await expect(page.locator('a[href^="/sac"], .region-name, .region-switch')).toHaveCount(0);
      expect(await kept(page), path).toBeNull();
    }
  });

  test("a region kept on the device sends nobody to an unlisted one", async ({ page }) => {
    await choose(page, { [KEY]: "sac" });
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Transit system" }).first()).toBeAttached();
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("offline, its banner doesn't date Caltrain's timetable", async ({ page }) => {
    await choose(page, { "caltrip.savedAt": "1799000000000", "caltrip.lastLive": "2027-01-04T17:57:00-08:00" });
    await page.goto("/sac/");
    await page.evaluate(() => dispatchEvent(new Event("offline")));
    await expect(page.getByRole("status").filter({ hasText: "Offline" })).toBeVisible();
    expect((await page.getByRole("status").filter({ hasText: "Offline" }).innerText()).replace(/\s+/g, " ")).toMatch(/showing what's saved on this device$/);
  });
});

test.describe("with Sacramento listed", () => {
  let site: Awaited<ReturnType<typeof serve>>;
  test.beforeAll(async () => { site = await serve("dist-listed"); });
  test.afterAll(() => site.close());
  const go = (page: Page, path: string) => page.goto(site.url + path);
  const at = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };
  const regions = (page: Page) => page.getByRole("navigation", { name: "Region" });

  test("every page says whose region it is, beside the mark, and links to its home", { tag: "@core" }, async ({ page }) => {
    for (const path of ["/", "/plan/", "/timetable/", "/stations/", "/stations/millbrae/", "/alerts/", "/ride/526/", "/systems/bart/"]) {
      await go(page, path);
      await expect(header(page).getByRole("link", { name: "Bay Area, home" }), path).toHaveAttribute("href", "/");
    }
    await go(page, "/sac/");
    await expect(header(page).getByRole("link", { name: "Sacramento, home" })).toHaveAttribute("href", "/sac/");
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });

  test("at 1440 the region's name opens the regions, by keyboard too, and Escape gives focus back", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await go(page, "/?region=bay");
    const control = page.locator(".region-switch summary");
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await control.focus();
    await page.keyboard.press("Enter");
    await expect(regions(page)).toBeVisible();
    await expect(regions(page).getByRole("link")).toHaveText([/^Bay Area.*Showing$/, /^Sacramento/]);
    await expect(regions(page).locator("[aria-current]")).toContainText("Bay Area");
    await expect(regions(page).getByRole("listitem").filter({ hasText: "Coming later" })).toHaveText([/^Los Angeles/, /^San Diego/]);
    for (const box of await regions(page).getByRole("link").all()) expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await expect(regions(page)).toBeHidden();
    await expect(control).toBeFocused();
    await control.click();
    await page.mouse.click(700, 700);
    await expect(regions(page)).toBeHidden();
  });

  test("a bare / goes to Sacramento after it was chosen, and the Bay's link comes back and stays", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await go(page, "/");
    await page.locator(".region-switch summary").click();
    await regions(page).getByRole("link", { name: /^Sacramento/ }).click();
    await expect(page).toHaveURL(/\/sac\/$/);
    expect(await kept(page)).toBe("sac");
    await go(page, "/");
    await expect(page).toHaveURL(/\/sac\/$/);
    await page.locator(".region-switch summary").click();
    await regions(page).getByRole("link", { name: /^Bay Area/ }).click();
    await expect(page).toHaveURL(/\/\?region=bay$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("San Francisco");
    expect(await kept(page)).toBe("bay");
    await go(page, "/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("San Francisco");
    expect(at(page)).toBe("/");
  });

  test("the region comes before the system: Sacramento over BART, and BART again once back in the Bay", async ({ page }) => {
    await choose(page, { [KEY]: "sac", "caltrip.system": "bart" });
    await go(page, "/");
    await expect(page).toHaveURL(/\/sac\/$/);
    expect(await kept(page, "caltrip.system")).toBe("bart");
    await go(page, "/stations/");
    expect(await kept(page)).toBe("bay");
    await go(page, "/");
    await expect(page).toHaveURL(/\/systems\/bart\/$/);
  });

  for (const bad of ["la", "sac ", "{}", "constructor"]) {
    test(`a stored region ${JSON.stringify(bad)} sends nobody anywhere`, async ({ page }) => {
      await choose(page, { [KEY]: bad });
      await go(page, "/");
      await expect(page.getByRole("navigation", { name: "Transit system" }).first()).toBeAttached();
      expect(at(page)).toBe("/");
    });
  }

  test("storage that throws leaves every page alone", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => { Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new DOMException("blocked", "SecurityError"); }; });
    for (const path of ["/", "/sac/"]) { await go(page, path); expect(at(page)).toBe(path); }
    expect(errors).toEqual([]);
  });

  for (const [path, button, rows] of [
    ["/?region=bay", "Caltrain Bay Area · 1 of 6 systems, choose a region or a transit system", 6],
    ["/sac/", "SacRT light rail Sacramento, choose a region or a transit system", 0],
  ] as const) {
    test(`at 390 the sheet on ${path} holds the regions too`, { tag: "@core" }, async ({ page }) => {
      await page.setViewportSize(PHONE);
      await go(page, path);
      await expect(page.locator('astro-island[component-url*="SystemSheet"]:not([ssr])')).toHaveCount(1, { timeout: 20_000 });
      await expect(page.locator(".region-switch")).toBeHidden();
      await page.getByRole("button", { name: button, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Region and transit system" });
      await expect(sheet.getByRole("navigation", { name: "Transit system" }).getByRole("link")).toHaveCount(rows);
      const links = sheet.getByRole("navigation", { name: "Region" }).getByRole("link");
      await expect(links).toHaveText([/^Bay Area/, /^Sacramento/]);
      await expect(sheet.getByText("Coming later")).toHaveCount(2);
      for (const l of await links.all()) expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await violations(page)).toEqual([]);
      // Closed and opened again, the links are still there: the island keeps the page's own HTML.
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await page.getByRole("button", { name: button, exact: true }).click();
      await links.last().click();
      await expect(page).toHaveURL(/\/sac\/$/);
    });
  }

  for (const theme of ["light", "dark"] as const) {
    test(`axe is clean with the switch open, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize(DESKTOP);
      for (const path of ["/?region=bay", "/sac/"]) {
        await go(page, path);
        await page.locator(".region-switch summary").click();
        await expect(regions(page)).toBeVisible();
        expect(await violations(page), path).toEqual([]);
      }
    });
  }

  test.describe("without script", () => {
    test.use({ javaScriptEnabled: false });
    test("at 390 the switch is on the page, and works", async ({ page }) => {
      await page.setViewportSize(PHONE);
      await go(page, "/sac/");
      await expect(page.getByRole("button", { name: /choose a/ })).toBeHidden();
      await page.locator(".region-switch summary").click();
      await regions(page).getByRole("link", { name: /^Bay Area/ }).click();
      await expect(page).toHaveURL(/\/\?region=bay$/);
    });
  });
});
