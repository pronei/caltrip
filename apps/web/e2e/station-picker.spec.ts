// The station bar's pickers on Plan, in a real browser against the built site: a sheet on a phone and a popover from
// 960px, the keyboard map, the swap rule, place names sent to Stations, and the native select without script.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const field = (page: Page, label: "From" | "To") => page.getByRole("button", { name: new RegExp(`^${label} `) });

test.describe("station picker on Plan", () => {
  test("a phone opens a sheet on the line, focused on the field's own station", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/plan/");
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

  test("from 960px a popover opens with focus in the filter, and the keyboard chooses", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/plan/");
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

  test("a name the line doesn't have goes to place search", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/plan/");
    await field(page, "To").click();
    await page.getByRole("combobox", { name: "Find a station" }).fill("berkeley");
    await expect(page.getByText("No station called “berkeley”")).toBeVisible();
    await expect(page.getByRole("link", { name: "Search places for “berkeley”" })).toHaveAttribute("href", "/stations?q=berkeley");
  });

  test("Stanford stays on the line but can't be chosen", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/plan/");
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

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  test("Plan's bar is native selects in a GET form", async ({ page }) => {
    await page.goto("/plan/");
    await expect(page.getByLabel("From", { exact: true })).toHaveJSProperty("tagName", "SELECT");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("palo-alto");
    await expect(page.getByRole("button", { name: "Show trains" })).toBeVisible();
  });
});

// Now: the saved-trip form (a phone, with no trip saved) and the Plan a trip card (from 960px), and the board that
// never repeats the hero's train. A fixed clock: a Wednesday at 10:00 in the morning, Pacific.
const MORNING = new Date("2026-12-09T18:00:00Z");
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

/** Layout shifts inside a form (the card, or the saved-trip form), as a `layout-shift` observer sees them. */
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
    const rows = page.locator('[aria-labelledby="desk-board"] li');
    await expect(rows).toHaveCount(4);
    for (const row of await rows.all()) expect((await row.innerText()).split("\n").map((x) => x.trim())).not.toContain(String(hero));
    // The board starts with the train after the hero's.
    expect((await rows.first().innerText()).split("\n").map((x) => x.trim())).toContain(String(hero + 2));
  });

  test("the card's From opens the picker, and Show trains lands on Plan with the pair", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: MORNING });
    await page.goto("/");
    const from = field(page, "From");
    await from.click();
    await page.getByRole("combobox", { name: "Find a station" }).fill("mill");
    await page.keyboard.press("Enter");
    await expect(from).toHaveAccessibleName("From Millbrae");
    await page.getByRole("button", { name: "Show trains" }).click();
    await expect(page).toHaveURL(/\/plan\/?\?from=millbrae&to=palo-alto/);
    await expect(field(page, "From")).toHaveAccessibleName("From Millbrae");
  });

  test("the card's swap button swaps the two", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: MORNING });
    await page.goto("/");
    await expect(field(page, "From")).toHaveAccessibleName("From San Francisco");
    await page.getByRole("button", { name: "Swap origin and destination" }).click();
    await expect(field(page, "From")).toHaveAccessibleName("From Palo Alto");
    await expect(field(page, "To")).toHaveAccessibleName("To San Francisco");
    await page.getByRole("button", { name: "Show trains" }).click();
    await expect(page).toHaveURL(/from=palo-alto&to=san-francisco/);
  });

  test("with the keyboard alone the card's pickers open, filter, choose and close, focus back on the field", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: MORNING });
    await page.goto("/");
    // The card's live fields are a chunk fetched as it hydrates (#250): a press before then is handed over, a key isn't.
    await expect(page.locator('form[action="/plan"] input[type="hidden"][name="to"]')).toHaveCount(1);
    const to = field(page, "To");
    await to.focus();
    await page.keyboard.press("ArrowDown");
    const filter = page.getByRole("combobox", { name: "Find a station" });
    await expect(filter).toBeFocused();
    await page.keyboard.type("gilr");
    await page.keyboard.press("Enter");
    await expect(to).toHaveAccessibleName("To Gilroy");
    await expect(to).toBeFocused();
    await to.press("ArrowDown");
    await expect(filter).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(filter).toBeHidden();
    await expect(to).toBeFocused();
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
    await expect(page.getByText("Train", { exact: false }).first()).toBeVisible();
  });

  for (const theme of ["light", "dark"] as const) {
    for (const [name, size, path] of [["card", DESKTOP, "/"], ["form", PHONE, "/?trip=none"]] as const) {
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

  for (const [name, size, path] of [["card", DESKTOP, "/"], ["saved-trip form", PHONE, "/?trip=none"]] as const) {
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

test.describe("Now without script", () => {
  test.use({ javaScriptEnabled: false, viewport: DESKTOP });
  test("the Plan a trip card is native selects and still GETs /plan", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByLabel("From", { exact: true })).toHaveJSProperty("tagName", "SELECT");
    await page.getByLabel("To", { exact: true }).selectOption("mountain-view");
    await page.getByRole("button", { name: "Show trains" }).click();
    await expect(page).toHaveURL(/\/plan\/?\?from=san-francisco&to=mountain-view/);
  });
});
