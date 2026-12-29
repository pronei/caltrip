// The station bar's pickers on Plan, in a real browser against the built site: a sheet on a phone and a popover from
// 960px, the keyboard map, the swap rule, place names sent to Stations, and the native select without script.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const field = (page: Page, label: "From" | "To") => page.getByRole("button", { name: new RegExp(`^${label} `) });
/** The bar's island has hydrated (Astro drops `ssr`): the server draws its closed fields too (#226), so they are on
    screen before they work. */
const hydrated = (page: Page) => expect(page.locator("astro-island:not([ssr]) form")).toHaveCount(1, { timeout: 20_000 });

test.describe("station picker on Plan", () => {
  test("a phone opens a sheet on the line, focused on the field's own station", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/plan/");
    await hydrated(page);
    const to = field(page, "To");
    await expect(to).toHaveAccessibleName("To Palo Alto");
    await to.click();
    const sheet = page.getByRole("dialog", { name: "To" });
    await expect(sheet).toBeVisible();
    const list = sheet.getByRole("listbox");
    await expect(list).toBeFocused();
    await expect(sheet.getByRole("option", { name: /^Palo Alto/ })).toHaveAttribute("aria-selected", "true");
    // The other end says what choosing it does, and does it.
    const sf = sheet.getByRole("option", { name: /^San Francisco/ });
    await expect(sf).toContainText("Your From station. Choosing it swaps the two.");
    await sf.click();
    await expect(sheet).toBeHidden();
    await expect(field(page, "From")).toHaveAccessibleName("From Palo Alto");
    await expect(field(page, "To")).toHaveAccessibleName("To San Francisco");
  });

  test("a phone's list opens at its top for San Francisco, its row whole and clear of the filter", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/plan/");
    await hydrated(page);
    await field(page, "From").click();
    const sheet = page.getByRole("dialog", { name: "From" });
    await expect(sheet.getByRole("listbox")).toBeFocused();
    await expect(sheet.getByRole("button", { name: "Use my location" })).toBeInViewport({ ratio: 1 });
    const filter = (await sheet.getByRole("combobox").boundingBox())!, row = (await sheet.getByRole("option", { selected: true }).boundingBox())!;
    expect(row.y).toBeGreaterThanOrEqual(filter.y + filter.height);
  });

  for (const width of [390, 320]) {
    test(`at ${width} every station's name fits its field, and the field is 44px whatever the name`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const [from, to] of [["san-francisco", "palo-alto"], ["south-san-francisco", "san-jose-diridon"], ["california-avenue", "south-san-francisco"]]) {
        await page.goto(`/plan/?from=${from}&to=${to}`);
        await hydrated(page);
        await page.evaluate(() => document.fonts.ready);
        for (const label of ["From", "To"] as const) {
          const m = await field(page, label).evaluate((b) => {
            const name = b.querySelector("span")!, range = document.createRange();
            range.selectNodeContents(name);
            return { height: b.getBoundingClientRect().height, cut: name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size };
          });
          expect(m.height, `${label} ${from} ${to}`).toBeCloseTo(44, 0);
          expect(m.cut, `${label} ${from} ${to}`).toBe(false);
          expect(m.lines, `${label} ${from} ${to}`).toBeLessThanOrEqual(width === 390 && from === "san-francisco" ? 1 : 2);
        }
      }
    });
  }

  test("from 960px a popover opens with focus in the filter, and the keyboard chooses", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/plan/");
    await hydrated(page);
    const from = field(page, "From");
    await from.focus();
    await page.keyboard.press("l");
    const filter = page.getByRole("combobox", { name: "Find a station" });
    await expect(filter).toBeFocused();
    await expect(filter).toHaveValue("l");
    await page.keyboard.type("aw");
    await expect(page.getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(from).toHaveAccessibleName("From Lawrence");
    await expect(from).toBeFocused();

    await from.press("ArrowDown");
    await expect(filter).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(filter).toBeHidden();
    await expect(from).toBeFocused();
    await expect(from).toHaveAccessibleName("From Lawrence");
  });

  // A press on something that can't take focus used to send it to <main>: the blur closed the popover and the same click
  // opened it again. In Safari the field itself is such a thing; in every browser its label is, which is what runs here.
  test("a press on the open field or its label closes the picker, and so does one outside", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/plan/");
    await hydrated(page);
    const from = field(page, "From"), dialog = page.getByRole("dialog", { name: "From" });
    const bar = page.locator("astro-island form");
    for (const press of [
      () => from.click(),
      () => bar.locator("label").filter({ hasText: /^From$/ }).click(),
      () => page.getByRole("contentinfo").click({ position: { x: 2, y: 2 } }),
    ]) {
      await from.click();
      await expect(page.getByRole("combobox", { name: "Find a station" })).toBeFocused();
      await press();
      await expect(dialog).toBeHidden();
      await page.waitForTimeout(400);
      await expect(dialog).toBeHidden();
      await expect(from).toHaveAttribute("aria-expanded", "false");
    }
    // A press on the popover's own text leaves it open.
    await from.click();
    await dialog.getByText("Near you", { exact: true }).click();
    await page.waitForTimeout(400);
    await expect(dialog).toBeVisible();
  });

  test("a name the line doesn't have goes to place search", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/plan/");
    await hydrated(page);
    await field(page, "To").click();
    await page.getByRole("combobox", { name: "Find a station" }).fill("berkeley");
    await expect(page.getByText("No station called “berkeley”")).toBeVisible();
    await expect(page.getByRole("link", { name: "Search places for “berkeley”" })).toHaveAttribute("href", "/stations?q=berkeley");
  });

  test("Stanford stays on the line but can't be chosen", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/plan/");
    await hydrated(page);
    await field(page, "To").click();
    const stanford = page.getByRole("option", { name: /^Stanford/ });
    await expect(stanford).toHaveAttribute("aria-disabled", "true");
    await expect(stanford).toContainText("No regular service.");
    // Playwright won't tap a disabled option of its own accord; a rider still can.
    await stanford.click({ force: true });
    await expect(page.getByRole("dialog", { name: "To" })).toBeVisible();
    await expect(field(page, "To")).toHaveAccessibleName("To Palo Alto");
  });
});

// #226: the bar's fields used to be native selects until hydration and the kit's closed fields after, about 10px
// taller, so hydrating moved the swap button, the bar's own line and everything under it. The server now draws the
// closed fields for readers with script, so hydration keeps the boxes it found. A phone, 6× slower, so the server's
// fields are on screen well before the island hydrates.
test.describe("the station bar hydrates in place", () => {
  for (const [page_, path] of [["Plan", "/plan/"], ["Timetable", "/timetable/"]] as const) {
    test(`${page_}'s bar doesn't move when it hydrates`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: PHONE, serviceWorkers: "block" });
      const page = await ctx.newPage();
      await observeFormShifts(page);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      await page.clock.install({ time: MORNING });
      await page.goto(path);
      await hydrated(page);
      await page.waitForTimeout(1000);
      expect(await formShifts(page)).toBe(0);
      await ctx.close();
    });
  }
});

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  // The server draws the kit's closed fields too, for readers with script (#226); without it they are hidden, so the
  // selects are found by role, which skips hidden elements.
  test("Plan's bar is native selects in a GET form", { tag: "@core" }, async ({ page }) => {
    await page.goto("/plan/");
    await expect(page.getByRole("combobox", { name: "From" })).toHaveJSProperty("tagName", "SELECT");
    await expect(page.getByRole("combobox", { name: "To" })).toHaveValue("palo-alto");
    await expect(page.getByRole("button", { name: /^From / })).toBeHidden();
    await expect(page.getByRole("button", { name: "Show trains" })).toBeVisible();
  });
});

// Now: the saved-trip form (with no trip saved), and the board that never repeats the hero's train. A fixed clock: a Wednesday at 10:00 in the morning, Pacific.
const MORNING = new Date("2026-12-09T18:00:00Z");
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

/** Layout shifts inside a form (the saved-trip form), as a `layout-shift` observer sees them. */
async function observeFormShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __formShifts: number[] };
    w.__formShifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Element }[] }[]) {
        if (!e.hadRecentInput && (e.sources ?? []).some((x) => x.node && (x.node.closest?.("form") || x.node.querySelector?.("form")))) w.__formShifts.push(e.value);
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const formShifts = (page: Page) => page.evaluate(() => (window as unknown as { __formShifts: number[] }).__formShifts.reduce((a, b) => a + b, 0));

test.describe("station picker on Now", () => {
  test("at 1440 no train is in both the hero and the board", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: MORNING });
    await page.goto("/");
    const hero = Number((await page.getByText(/^Train \d+$/).first().innerText()).replace("Train ", ""));
    const rows = page.locator('[aria-labelledby="desk-board"] li[data-carry]');
    await expect(rows).toHaveCount(4);
    for (const row of await rows.all()) expect((await row.innerText()).split("\n").map((x) => x.trim())).not.toContain(String(hero));
    // The board starts with the train after the hero's.
    expect((await rows.first().innerText()).split("\n").map((x) => x.trim())).toContain(String(hero + 2));
  });

  test("at 390 the saved-trip form's list opens on the line and a pair can be saved", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.clock.install({ time: MORNING });
    await page.goto("/?trip=none");
    await expect(page.getByRole("heading", { name: "Save the trip you ride most" })).toBeVisible();
    const to = field(page, "To");
    await to.click();
    const sheet = page.getByRole("dialog", { name: "To" });
    await expect(sheet.getByRole("listbox")).toBeFocused();
    await sheet.getByRole("option", { name: /^Mountain View/ }).click();
    await expect(sheet).toBeHidden();
    await expect(to).toHaveAccessibleName("To Mountain View");
    await page.getByRole("button", { name: "Save this trip" }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("caltrip.savedTrip"))).toBe(JSON.stringify({ from: "san-francisco", to: "mountain-view" }));
    // The hero's train, by its number: a bare "Train" also matches "Caltrain's timetable" in the sources card, which is
    // in the page, hidden, as soon as it has loaded.
    await expect(page.getByText(/^Train \d+$/).first()).toBeVisible();
  });

  for (const theme of ["light", "dark"] as const) {
    for (const [name, size, path] of [["form", PHONE, "/?trip=none"], ["form", DESKTOP, "/?trip=none"]] as const) {
      test(`axe is clean at ${size.width} in ${theme} with the ${name}'s picker open`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize(size);
        await page.clock.install({ time: MORNING });
        await page.goto(path);
        await field(page, "From").click();
        await expect(page.getByRole("dialog", { name: "From" })).toBeVisible();
        await page.waitForTimeout(400);
        const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  }

  for (const [name, size, path] of [["saved-trip form", PHONE, "/?trip=none"]] as const) {
    test(`the ${name} hydrates without a layout shift`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: size, serviceWorkers: "block" });
      const page = await ctx.newPage();
      await observeFormShifts(page);
      await page.clock.install({ time: MORNING });
      await page.goto(path);
      await expect(field(page, "From")).toBeVisible();
      await page.waitForTimeout(1500);
      expect(await formShifts(page)).toBe(0);
      await ctx.close();
    });
  }
});
