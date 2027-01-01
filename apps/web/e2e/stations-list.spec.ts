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

const systems = (page: Page) => page.getByRole("group", { name: "Systems" });
const chip = (page: Page, name: string) => systems(page).getByRole("button", { name: new RegExp(`^${name}\\b`) });
const field = (page: Page) => page.getByRole("searchbox", { name: "Search stations, stops and places" });
const tally = (page: Page) => page.locator("#station-search [role=status]");
const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const names = (page: Page) => page.locator("[data-row] a > span:nth-child(3)").allTextContents();

test.describe("the chips and the search", () => {
  test("All is chosen at first; a system's chip narrows the list and says how many", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const total = await distinct(page);
    await expect(systems(page).getByRole("button")).toHaveText([/^All/, /^Caltrain/, /^BART/, /^VTA light rail/, /^Muni Metro/, /^Ferries/, /^Regional rail/]);
    await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "true");
    await expect(tally(page)).toHaveText(`${total} in all`);
    await chip(page, "BART").click();
    await expect.poll(() => groupNames(page)).not.toContain("Caltrain");
    expect((await groupNames(page)).every((n) => n.startsWith("BART · "))).toBe(true);
    const n = await distinct(page);
    await expect(chip(page, "BART")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "BART")).toHaveAccessibleName(new RegExp(`^BART, ${n} stations`));
    await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "false");
    await expect(tally(page)).toHaveText(new RegExp(`^${n} of ${total}`));
    await chip(page, "All").click();
    await expect(tally(page)).toHaveText(`${total} in all`);
    await expect.poll(() => distinct(page)).toBe(total);
  });
  test("typing narrows across systems and marks the match", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await field(page).fill("san");
    await expect.poll(async () => (await names(page)).every((n) => fold(n).includes("san"))).toBe(true);
    for (const m of await rows(page).evaluateAll((li) => li.map((x) => x.querySelector("mark")?.textContent ?? ""))) expect(fold(m)).toBe("san");
    expect(new Set((await groupNames(page)).map((n) => n.split(" · ")[0])).size).toBeGreaterThan(2);
    await expect(chip(page, "Caltrain")).toHaveAccessibleName(new RegExp(`^Caltrain, ${await group(page, "Caltrain").locator("[data-row]").count()} stations$`));
  });
  test("nothing matching says so; Enter with one match opens it", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await field(page).fill("zzzz");
    await expect(page.getByText("No station matches “zzzz”")).toBeVisible();
    await expect(page.getByText("Try fewer letters, or another system.")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await field(page).fill("%");
    await expect(page.getByText("No station matches “%”")).toBeVisible();
    await field(page).fill("millbr");
    await field(page).press("Enter");
    await expect(page).toHaveURL(/\/stations\/millbrae\/$/);
  });
  test("?q= in the address fills the field", async ({ page }) => {
    await open(page, "/stations/?q=palo");
    await expect(field(page)).toHaveValue("palo");
    await expect.poll(async () => (await names(page)).every((n) => /palo/i.test(n))).toBe(true);
  });
  test("places still show under the list", async ({ page }) => {
    await open(page);
    await field(page).fill("stanford");
    await expect(page.getByRole("heading", { name: "Places" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 }).first()).toContainText(/stanford/i);
  });
  test("Near me asks only on a press and says the nearest station", async ({ browser }) => {
    const ctx = await browser.newContext({ geolocation: { latitude: 37.4434, longitude: -122.1651 }, permissions: ["geolocation"] });
    const page = await ctx.newPage();
    await open(page);
    await expect(page.getByRole("heading", { name: "Near you" })).toHaveCount(0);
    await page.getByRole("button", { name: "Near me" }).click();
    await expect(page.getByText(/^Nearest (Caltrain )?station to you: Palo Alto/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Near you" })).toBeVisible();
    await ctx.close();
  });
  test("at 390 the chips scroll sideways and the chosen one is in view", async ({ page }) => {
    await open(page, "/stations/", PHONE);
    await field(page).focus();
    await chip(page, "Regional rail").focus();
    await page.keyboard.press("Enter");
    await expect(chip(page, "Regional rail")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "Regional rail")).toBeInViewport({ ratio: 1 });
    await chip(page, "All").evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    await expect(chip(page, "All")).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

test.describe("Shunt", () => {
  // The suite runs with reduced motion; the last test here keeps it.
  const motion = (page: Page) => page.emulateMedia({ reducedMotion: "no-preference" });
  const caltrainRow = '[data-row="caltrain|san-francisco"]';
  const moving = (page: Page) => page.locator("[data-row], section > [data-carry]").evaluateAll((els) => els.filter((e) => e.getAnimations().length > 0).length);
  test("narrowing moves in three beats and ends on the right rows", async ({ page }) => {
    await motion(page);
    await open(page);
    // Read in the page, frame by frame: a round trip to the test takes longer than the first beat.
    const seen = await page.evaluate(async (row) => {
      const out: { at: number; leaving: boolean; there: boolean; gliding: number }[] = [];
      // The document's own timeline: the test's fixed clock can hold performance.now() still.
      const now = () => Number(document.timeline.currentTime);
      const start = now();
      (document.querySelector('[data-chip="bart"] button') as HTMLButtonElement).click();
      while (now() - start < 1200) {
        await new Promise((r) => requestAnimationFrame(r));
        const el = document.querySelector(row);
        out.push({ at: now() - start, leaving: el?.hasAttribute("data-leaving") ?? false, there: el !== null, gliding: [...document.querySelectorAll("[data-row]")].filter((e) => e.getAnimations().some((a) => !(a instanceof CSSAnimation))).length });
      }
      return out;
    }, caltrainRow);
    expect(seen.some((s) => s.leaving), "the Caltrain rows Depart").toBe(true);
    const gone = seen.find((s) => !s.there)!;
    expect(gone.at).toBeGreaterThanOrEqual(150);
    expect(seen.filter((s) => s.leaving).every((s) => s.gliding === 0), "nothing closes up until they have gone").toBe(true);
    expect(seen.some((s) => s.gliding > 0), "then the BART rows Carry up").toBe(true);
    await expect(page.locator(caltrainRow)).toHaveCount(0);
    await expect.poll(() => moving(page)).toBe(0);
  });
  test("coming back, the newcomers Arrive", async ({ page }) => {
    await motion(page);
    await open(page);
    await chip(page, "BART").click();
    await expect(page.locator(caltrainRow)).toHaveCount(0);
    // Watched in the page: the Arrive is over sooner than a test outside it can be sure to look.
    const arrived = await page.evaluate(async (row) => {
      let seen = false;
      (document.querySelector('[data-chip="all"] button') as HTMLButtonElement).click();
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        seen ||= document.querySelector(row)?.getAnimations().some((a) => a instanceof CSSAnimation && a.animationName === "ct-arrive") ?? false;
      }
      return seen;
    }, caltrainRow);
    expect(arrived).toBe(true);
    await expect(page.locator(".ct-arrive[data-row]")).toHaveCount(0);
    await expect(page.locator(caltrainRow)).toHaveCount(1);
  });
  test("typing faster than the motion ends on the last text", { tag: "@core" }, async ({ page }) => {
    await motion(page);
    await open(page);
    await field(page).pressSequentially("san j", { delay: 20 });
    await expect.poll(async () => { const n = await names(page); return n.length > 0 && n.every((x) => fold(x).includes("san j")); }).toBe(true);
    await expect(page.locator("[data-leaving]")).toHaveCount(0);
    expect(await distinct(page)).toBe(Number((await tally(page).textContent())!.split(" ")[0]));
  });
  test("with reduced motion the list changes at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const after = await page.evaluate(async (row) => {
      (document.querySelector('[data-chip="bart"] button') as HTMLButtonElement).click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { there: document.querySelector(row) !== null, moving: document.querySelector("#station-search")!.parentElement!.getAnimations({ subtree: true }).length };
    }, caltrainRow);
    expect(after).toEqual({ there: false, moving: 0 });
  });
});
