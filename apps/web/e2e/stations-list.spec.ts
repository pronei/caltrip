// Stations, every system by line (WP37): the list, its chips and search, Shunt, and the card of line switches. Figures
// are read from the page, never typed, so a weekly network refresh doesn't fail them.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

async function open(page: Page, path = "/stations/", size = DESK) {
  await page.clock.setFixedTime(EVENING);
  await routeLive(page);
  await page.setViewportSize(size);
  await page.goto(path);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0, { timeout: 15_000 });
}
const rows = (page: Page) => page.locator("[data-row]");
/** A system's part of the list, by its name; and one of its lines' lists, as "BART · Red". */
const system = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const systemNames = (page: Page) => page.locator("section:has([data-row]) h2").allTextContents();
const groupNames = (page: Page) => page.locator("section [role=group]:has([data-row])").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
/** How many stations the rows on the page are, each once. */
const distinct = (page: Page) => rows(page).locator("a").evaluateAll((as) => new Set(as.map((a) => a.getAttribute("href"))).size);

async function wholeList(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stations");
  const n = await distinct(page);
  expect(n).toBeGreaterThan(200);
  await expect(page.getByText(/stations, stops and terminals on six systems/)).toHaveText(new RegExp(`^${n} `));
  expect(await systemNames(page)).toEqual(["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"]);
  return groupNames(page);
}

test.describe("the list", () => {
  test("every station of six systems is on the page, by system and line", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const names = await wholeList(page);
    expect(names).toContain("BART · Red");
    const first = system(page, "Caltrain").locator("[data-row] a").first();
    await expect(first).toHaveAttribute("href", "/stations/san-francisco/");
    await expect(first).toContainText("San Francisco");
    await expect(first).toContainText("Zone 1");
    for (const href of await group(page, "BART · Red").locator("[data-row] a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))) expect(href).toMatch(/^\/map\/lines\/\?stop=bart:/);
    await expect(system(page, "Caltrain").getByRole("link", { name: /Stanford.*No regular service/ })).toHaveAttribute("href", "/stations/stanford/");
  });
  test("a row names its system and where a rider can change, in words", async ({ page }) => {
    await open(page);
    await expect(system(page, "Caltrain").getByRole("link", { name: /^Caltrain: Millbrae.*change for BART.*Zone 2/ })).toHaveCount(1);
    await expect(group(page, "BART · Red").getByRole("link", { name: /^BART: Millbrae.*change for Caltrain.*also Yellow/ })).toHaveCount(1);
  });
  test("a system's mark is on its head, not on its rows; each line is one unbroken list", async ({ page }) => {
    await open(page);
    const bart = system(page, "BART"), red = group(page, "BART · Red");
    await expect(bart.getByRole("heading", { level: 2 })).toHaveText("BART");
    await expect(bart.getByRole("heading", { level: 3, name: "Red" })).toHaveCount(1);
    // San Leandro has nowhere to change, so no mark at all.
    await expect(bart.getByRole("link", { name: /^BART: San Leandro/ }).first().locator("svg")).toHaveCount(0);
    expect(await red.locator("[data-row]").evaluateAll((li) => new Set(li.map((x) => Math.round(x.getBoundingClientRect().left))).size)).toBe(1);
    const stations = await bart.locator("[data-row] a").evaluateAll((as) => new Set(as.map((a) => a.getAttribute("href"))).size);
    await expect(bart.locator("h2 ~ p").last()).toHaveText(`${stations} stations`);
    // Caltrain's one line has no head of its own.
    await expect(system(page, "Caltrain").getByRole("heading")).toHaveCount(1);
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
const names = (page: Page) => page.locator("[data-row] a > span:nth-child(2)").allTextContents();

test.describe("the chips and the search", () => {
  test("All is chosen at first; a system's chip narrows the list and says how many", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const total = await distinct(page);
    await expect(systems(page).getByRole("button")).toHaveText([/^All/, /^Caltrain/, /^BART/, /^VTA light rail/, /^Muni Metro/, /^Ferries/, /^Regional rail/]);
    await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "true");
    await expect(tally(page)).toHaveText(`${total} in all`);
    await chip(page, "BART").click();
    await expect.poll(() => systemNames(page)).toEqual(["BART"]);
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
    expect((await systemNames(page)).length).toBeGreaterThan(2);
    await expect(chip(page, "Caltrain")).toHaveAccessibleName(new RegExp(`^Caltrain, ${await system(page, "Caltrain").locator("[data-row]").count()} stations$`));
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
  test("the system can be typed beside the name, and a name two places share opens neither", async ({ page }) => {
    await open(page);
    await field(page).fill("millbrae bart");
    await expect.poll(() => distinct(page)).toBe(1);
    await expect(rows(page).first()).toHaveAttribute("data-row", /^bart:/);
    await expect(rows(page).first().locator("mark")).toHaveText("Millbrae");
    await field(page).fill("blossom hill");
    await expect.poll(() => distinct(page)).toBe(2);
    await field(page).press("Enter");
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/stations\/$/);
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

test.describe("the card of a system's lines", () => {
  const card = (page: Page, name = "BART") => page.getByRole("group", { name: name === "Ferries" ? "Ferry routes" : `${name} lines`, exact: true });
  const on = (page: Page, name?: string) => card(page, name).getByRole("switch", { checked: true });
  const rest = (page: Page, name: string) => chip(page, name).hover();
  const title = (page: Page) => page.getByRole("heading", { level: 1 });

  test("with a mouse: rest on BART opens its lines; moving away closes them", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await rest(page, "BART");
    await expect(card(page)).toBeVisible();
    const n = await card(page).getByRole("switch").count();
    expect(n).toBeGreaterThan(1);
    await expect(card(page)).toContainText(`${n} of ${n} on`);
    await expect(card(page)).toContainText("Move away to close");
    const [c, b] = [(await chip(page, "BART").boundingBox())!, (await card(page).boundingBox())!];
    expect(Math.abs(c.x - b.x)).toBeLessThanOrEqual(1);
    expect(b.y).toBeLessThanOrEqual(c.y + c.height + 1); // no gap to cross
    await card(page).getByRole("switch").nth(2).hover();
    await page.waitForTimeout(300);
    await expect(card(page)).toBeVisible();
    await title(page).hover();
    await expect(card(page)).toHaveCount(0, { timeout: 400 });
    await rest(page, "Caltrain");
    await page.waitForTimeout(400);
    await expect(page.locator("[data-line-card]")).toHaveCount(0);
  });
  test("a line switched off leaves the list and the chip says so; all off says so, with a way back", async ({ page }) => {
    await open(page);
    await rest(page, "BART");
    await expect(card(page)).toBeVisible();
    const n = await card(page).getByRole("switch").count();
    await card(page).getByRole("switch", { name: /^Grey/ }).click();
    await expect(card(page).getByRole("switch", { name: /^Grey/ })).toHaveAttribute("aria-checked", "false");
    await expect(group(page, "BART · Grey")).toHaveCount(0);
    await expect(chip(page, "BART")).toContainText(`${n - 1} of ${n} lines`);
    await expect(chip(page, "BART")).toHaveAccessibleName(new RegExp(`^BART, \\d+, ${n - 1} of ${n} lines, switches shown$`));
    await expect(card(page)).toBeVisible();
    await card(page).getByRole("button", { name: "All off" }).click();
    await expect(page.locator('[data-row^="bart:"]')).toHaveCount(0);
    await expect(page.getByText("Every line here is switched off")).toHaveCount(0);
    await expect(card(page).getByRole("button", { name: "All off" })).toHaveAttribute("aria-disabled", "true");
    await chip(page, "BART").click();
    await expect(page.getByText("Every line here is switched off")).toBeVisible();
    await field(page).fill("san");
    await expect(page.getByText("Every line here is switched off")).toBeVisible();
    await field(page).fill("");
    await page.getByRole("button", { name: "Switch every line back on" }).click();
    await expect.poll(async () => (await groupNames(page)).length).toBe(n);
    await expect(chip(page, "BART")).toBeFocused(); // the button that was pressed is gone
  });
  test("the switches hold while another system is chosen", async ({ page }) => {
    await open(page);
    await chip(page, "BART").click();
    await card(page).getByRole("switch", { name: /^Grey/ }).click();
    await chip(page, "Muni Metro").click();
    await expect(on(page, "Muni Metro")).toHaveCount(await card(page, "Muni Metro").getByRole("switch").count());
    await chip(page, "BART").click();
    await expect(card(page).getByRole("switch", { name: /^Grey/ })).toHaveAttribute("aria-checked", "false");
    await expect(group(page, "BART · Grey")).toHaveCount(0);
  });
  test("sliding from BART to VTA light rail moves one card and swaps its rows", async ({ page }) => {
    await open(page);
    await rest(page, "BART");
    await expect(card(page)).toBeVisible();
    await page.locator("[data-line-card]").evaluate((el) => { (el as HTMLElement).dataset.same = "yes"; });
    await rest(page, "VTA light rail");
    await expect(card(page, "VTA light rail")).toHaveAttribute("data-same", "yes");
    await expect(card(page)).toHaveCount(0);
    const [c, b] = [(await chip(page, "VTA light rail").boundingBox())!, (await card(page, "VTA light rail").boundingBox())!];
    expect(Math.abs(c.x - b.x)).toBeLessThanOrEqual(1);
  });
  test("the ferries' twelve scroll inside the card, which stays inside the page", async ({ page }) => {
    await open(page);
    await rest(page, "Ferries");
    const list = card(page, "Ferries").getByRole("list");
    await expect(list).toBeVisible();
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    for (const name of ["Ferries", "Regional rail"]) {
      await rest(page, name);
      await expect(card(page, name)).toBeVisible();
      const b = (await card(page, name).boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(DESK.width);
      expect(b.y + b.height).toBeLessThanOrEqual(DESK.height);
    }
  });
  test("a press elsewhere and a scroll close it", async ({ page }) => {
    await open(page);
    for (const leave of [() => field(page).dispatchEvent("pointerdown", { pointerType: "mouse", bubbles: true }), () => page.evaluate(() => scrollBy(0, 60))]) {
      await title(page).hover();
      await rest(page, "BART");
      await expect(card(page)).toBeVisible();
      await leave();
      await expect(card(page)).toHaveCount(0);
      await page.evaluate(() => scrollTo(0, 0));
    }
  });
  test("by keyboard: Enter opens, Down goes in, Space switches, Escape returns; tabbing out closes it", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await chip(page, "BART").focus();
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
    await expect(chip(page, "BART")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ArrowDown");
    const first = card(page).getByRole("switch").first();
    await expect(first).toBeFocused();
    await page.keyboard.press("Space");
    await expect(first).toHaveAttribute("aria-checked", "false");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
    await expect(chip(page, "BART")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await card(page).getByRole("button", { name: "All off" }).focus();
    await page.keyboard.press("Tab");
    await expect(card(page)).toHaveCount(0);
    await expect(rows(page).first().locator("a")).toBeFocused();
  });

  const touch = { hasTouch: true, isMobile: true, viewport: PHONE, reducedMotion: "reduce" as const };
  test("by touch at 390: a tap opens, a tap elsewhere only closes, the next tap opens a row", { tag: "@core" }, async ({ browser }) => {
    const ctx = await browser.newContext(touch);
    const page = await ctx.newPage();
    await open(page, "/stations/", PHONE);
    await chip(page, "Muni Metro").scrollIntoViewIfNeeded();
    await chip(page, "Muni Metro").tap();
    await expect(card(page, "Muni Metro")).toBeVisible();
    await expect(card(page, "Muni Metro")).toContainText("Tap anywhere else to close");
    const n = await card(page, "Muni Metro").getByRole("switch").count();
    await expect(on(page, "Muni Metro")).toHaveCount(n);
    await expect(rows(page).first()).toHaveAttribute("data-row", /^muni:/);
    // A row below the card, above the tab bar.
    const at = await page.evaluate(() => {
      const under = document.querySelector("[data-line-card]")!.getBoundingClientRect().bottom, bar = document.querySelector("nav.tabbar")!.getBoundingClientRect().top;
      const a = [...document.querySelectorAll("[data-row] a")].find((x) => x.getBoundingClientRect().top > under && x.getBoundingClientRect().bottom < bar)!;
      const r = a.getBoundingClientRect();
      return { x: r.x + 80, y: r.y + r.height / 2, href: a.getAttribute("href")! };
    });
    const url = page.url();
    await page.touchscreen.tap(at.x, at.y);
    await expect(card(page, "Muni Metro")).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(page.url()).toBe(url);
    // The field too: the tap that closes the card doesn't bring up a keyboard.
    await chip(page, "Muni Metro").tap();
    await expect(card(page, "Muni Metro")).toBeVisible();
    await field(page).tap();
    await expect(card(page, "Muni Metro")).toHaveCount(0);
    await expect(field(page)).not.toBeFocused();
    // Again on the open chip closes it; a scroll does too.
    await chip(page, "Muni Metro").tap();
    await expect(card(page, "Muni Metro")).toBeVisible();
    await chip(page, "Muni Metro").tap();
    await expect(card(page, "Muni Metro")).toHaveCount(0);
    await chip(page, "Muni Metro").tap();
    await expect(card(page, "Muni Metro")).toBeVisible();
    await page.waitForTimeout(800); // the list has settled
    await page.evaluate(() => scrollBy(0, 40));
    await expect(card(page, "Muni Metro")).toHaveCount(0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.touchscreen.tap(at.x, at.y);
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("station")).toBe(at.href.split("?stop=")[1]);
    await ctx.close();
  });
  test("a laptop with a touch screen: a mouse hover opens it, a touch tap follows the touch rules", async ({ browser }) => {
    const ctx = await browser.newContext({ hasTouch: true, viewport: DESK, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    // With touch on, this browser says nothing hovers; such a laptop's primary pointer is its mouse or trackpad.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q === "(hover: hover) and (pointer: fine)" ? ({ ...real("all"), matches: true } as MediaQueryList) : real(q));
    });
    await open(page);
    await rest(page, "BART");
    await expect(card(page)).toBeVisible();
    await title(page).hover();
    await expect(card(page)).toHaveCount(0);
    await chip(page, "BART").tap();
    await expect(card(page)).toContainText("Tap anywhere else to close");
    await page.waitForTimeout(400);
    await expect(card(page)).toBeVisible();
    await chip(page, "BART").tap();
    await expect(card(page)).toHaveCount(0);
    await ctx.close();
  });
  /** Whether the middle of each is on the screen and nothing covers it. */
  const inReach = (page: Page, names: RegExp[]) => page.evaluate((sources) => sources.map((x) => {
    const el = [...document.querySelectorAll<HTMLElement>("[data-line-card] button")].find((b) => new RegExp(x).test(b.textContent!.trim()))!;
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), names.map((n) => n.source));
  // A 1280x900 window at 200% zoom; the same with a toolbar more; and 1280x1024 at 400%.
  for (const size of [{ width: 640, height: 450 }, { width: 640, height: 360 }, { width: 320, height: 256 }]) {
    test(`at ${size.width} by ${size.height} the keyboard reaches every line`, async ({ page }) => {
      await open(page, "/stations/", size);
      await chip(page, "BART").focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      const n = await card(page).getByRole("switch").count();
      for (let i = 0; i < n; i++) {
        const one = card(page).getByRole("switch").nth(i);
        await expect(one).toBeFocused();
        await page.waitForTimeout(120); // a scroll it caused would have closed the card by now
        expect(await one.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `switch ${i + 1}`).toBe(true);
        await page.keyboard.press("Space");
        await expect(one).toHaveAttribute("aria-checked", "false");
        await page.waitForTimeout(800); // no longer covered by the list settling
        await page.keyboard.press("Tab");
      }
      await expect(card(page).getByRole("button", { name: "All on" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(on(page)).toHaveCount(n);
    });
  }
  test("by touch on a phone on its side, the lines and the buttons are in reach", async ({ browser }) => {
    const ctx = await browser.newContext({ ...touch, viewport: { width: 844, height: 390 } });
    const page = await ctx.newPage();
    await open(page, "/stations/", { width: 844, height: 390 });
    await chip(page, "BART").tap();
    await expect(card(page)).toBeVisible();
    expect(await inReach(page, [/^All on$/, /^All off$/])).toEqual([true, true]);
    const n = await card(page).getByRole("switch").count();
    await card(page).getByRole("switch").nth(n - 1).tap();
    await expect(on(page)).toHaveCount(n - 1);
    await card(page).getByRole("button", { name: "All off" }).tap();
    await expect(on(page)).toHaveCount(0);
    await page.waitForTimeout(900);
    expect(await inReach(page, [/^All on$/])).toEqual([true]);
    await card(page).getByRole("button", { name: "All on" }).tap();
    await expect(on(page)).toHaveCount(n);
    await ctx.close();
  });
  for (const size of [{ width: 320, height: 640 }, { width: 375, height: 667 }]) {
    test(`at ${size.width} wide the card is the page's width, scrolls inside and clears the tab bar`, async ({ page }) => {
      await open(page, "/stations/", size);
      await chip(page, "Ferries").focus();
      await page.keyboard.press("Enter");
      await expect(card(page, "Ferries")).toBeVisible();
      const b = (await card(page, "Ferries").boundingBox())!, bar = (await page.locator("nav.tabbar").boundingBox())!;
      expect([b.x, b.width]).toEqual([16, size.width - 32]);
      expect(b.y + b.height).toBeLessThanOrEqual(bar.y);
      expect(await card(page, "Ferries").getByRole("list").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
    });
  }
  for (const size of [PHONE, DESK]) for (const colorScheme of ["light", "dark"] as const) {
    test(`axe is clean at ${size.width} in ${colorScheme} with the card open and a line off`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await open(page, "/stations/", size);
      await chip(page, "BART").focus();
      await page.keyboard.press("Enter");
      await card(page).getByRole("switch", { name: /^Grey/ }).press("Space");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});
