// Stations, every system by line (WP37): the list, its chips and search, Shunt, and the card of line switches. Figures
// are read from the page, never typed, so a weekly network refresh doesn't fail them.
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const LOOSE = "On no line in this week's data";

async function open(page: Page, path = "/stations/", size = DESK) {
  await page.clock.setFixedTime(EVENING);
  await routeLive(page);
  await page.setViewportSize(size);
  await page.goto(path);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0, { timeout: 15_000 });
}
const rows = (page: Page) => page.locator("[data-row]");
const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const groupNames = (page: Page) => page.locator("section:has([data-row]) h2").allTextContents();
/** How many stations the rows on the page are, each once. */
const distinct = (page: Page) => rows(page).locator("a").evaluateAll((as) => new Set(as.map((a) => a.getAttribute("href"))).size);

async function wholeList(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stations");
  const n = await distinct(page);
  expect(n).toBeGreaterThan(200);
  await expect(page.getByText(/stations, stops and terminals on six systems/)).toHaveText(new RegExp(`^${n} `));
  const names = await groupNames(page);
  expect(names[0]).toBe("Caltrain");
  expect(names.at(-1)).toBe(LOOSE);
  return names;
}

test.describe("the list", () => {
  test("every station of six systems is on the page, by line", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const names = await wholeList(page);
    expect(names).toContain("BART · Red");
    const first = group(page, "Caltrain").locator("[data-row] a").first();
    await expect(first).toHaveAttribute("href", "/stations/san-francisco/");
    await expect(first).toContainText("San Francisco");
    await expect(first).toContainText("Zone 1");
    for (const href of await group(page, "BART · Red").locator("[data-row] a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))) expect(href).toMatch(/^\/map\/lines\/\?stop=bart:/);
    await expect(group(page, "Caltrain").getByRole("link", { name: /Stanford.*No regular service/ })).toHaveAttribute("href", "/stations/stanford/");
  });
  test("a row names its system and where a rider can change, in words", async ({ page }) => {
    await open(page);
    await expect(group(page, "Caltrain").getByRole("link", { name: /^Caltrain: Millbrae.*change for BART.*Zone 2/ })).toHaveCount(1);
    await expect(group(page, "BART · Red").getByRole("link", { name: /^BART: Millbrae.*change for Caltrain.*also Yellow/ })).toHaveCount(1);
  });
  test("rows are 44px to touch, and nothing runs off the side at 320", async ({ page }) => {
    await open(page, "/stations/", { width: 320, height: 700 });
    expect(await rows(page).locator("a").evaluateAll((as) => Math.min(...as.map((a) => a.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
  test.describe("without script", () => {
    test.use({ javaScriptEnabled: false });
    test("the list is all there, and no chip or card", async ({ page }) => {
      await page.goto("/stations/");
      await wholeList(page);
      await expect(page.getByRole("group", { name: "Systems" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Near me" })).toHaveCount(0);
    });
  });
});
