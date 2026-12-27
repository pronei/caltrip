// A switch for every line (WP32, boards 27 and 28 of "Map: Lines"): each system's card, opened, holds its lines as
// Chips; a line switched off is gone from the map with its trains; the two kinds of switch never disagree (its last
// line off switches the system off; a line on from off switches the system on with that line alone; the system's own
// switch gives every line); the set is kept on the device; and On the map comes first in the Bay pane.
// Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING_NETWORK as NETWORK } from "./fixtures/marks";
import { EVENING, routeLive } from "./live";

type W = Window & {
  __caltripMap: { isMoving(): boolean; getSource(id: string): { serialize(): { data: { features: { properties: { id: string } }[] } } } };
  __caltripTrains(): { id: string; line: string }[];
};
const shell = '[class*="_shell_"]';
const LINES_KEY = "caltrip.mapLines";
const BART = ["Blue", "Green", "Grey", "Orange", "Red", "Yellow"];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

async function open(page: Page, path = "/map/") {
  await page.clock.install({ time: EVENING });
  await routeLive(page, { network: NETWORK });
  await page.goto(path);
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await page.waitForFunction(() => !(window as unknown as W).__caltripMap.isMoving());
}

const card = (page: Page) => page.locator("[data-system-card='bart']");
const head = (page: Page) => card(page).locator("button[aria-expanded]");
const bartSwitch = (page: Page) => page.getByRole("switch", { name: "BART on the map" });
const chips = (page: Page) => page.getByRole("group", { name: "BART lines on the map" }).getByRole("button");
const chip = (page: Page, line: string) => chips(page).filter({ hasText: new RegExp(`^${line}$`) });
const drawnLines = (page: Page) => page.evaluate(() => (window as unknown as W).__caltripMap.getSource("lines").serialize().data.features.map((f) => f.properties.id).filter((id) => id.startsWith("bart:")).sort());
const trainsOn = (page: Page, line: string) => page.evaluate((l) => (window as unknown as W).__caltripTrains().filter((d) => d.line === l).length, line);
const pressed = async (page: Page) => (await chips(page).evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-pressed"))));

/** BART's card opened, its chips there (they arrive after hydration). On a phone, the sheet raised to its switches. */
async function openBart(page: Page, phone: boolean) {
  if (phone) {
    await page.locator("button[data-systems-button]").click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
  }
  await head(page).click();
  await expect(card(page)).toHaveAttribute("data-state", "open");
  await expect(chips(page)).toHaveCount(6);
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const phone = size.width < 900;
  for (const theme of ["light", "dark"] as const) {
    test.describe(`line switches at ${size.width}, ${theme}`, () => {
      test.use({ viewport: size, colorScheme: theme, ...(phone ? { hasTouch: true, isMobile: true } : {}) });

      test("BART's chips, in step with its switch, on the map, and kept for the next visit", { tag: size.width === 1440 && theme === "light" ? "@core" : [] }, async ({ page }) => {
        await open(page);
        await openBart(page, phone);
        // All six pressed, in the key's order, each named with its system and that it is shown.
        await expect(chips(page)).toHaveText(BART);
        expect(await pressed(page)).toEqual(BART.map(() => "true"));
        await expect(chip(page, "Green")).toHaveAccessibleName("BART Green line, shown");
        await expect(head(page)).toContainText("6 lines · 42 trains · estimated from BART’s stop times");
        await expect.poll(() => drawnLines(page)).toEqual(["bart:blue", "bart:green", "bart:grey", "bart:orange", "bart:red", "bart:yellow"]);

        // Green off: five lines drawn, no Green train, the card counting five lines and their trains.
        await chip(page, "Green").click();
        await expect(chip(page, "Green")).toHaveAttribute("aria-pressed", "false");
        await expect(chip(page, "Green")).toHaveAccessibleName("BART Green line, hidden");
        await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "true");
        await expect(head(page)).toContainText("5 of 6 lines · 34 trains · estimated from BART’s stop times");
        await expect.poll(() => drawnLines(page)).toEqual(["bart:blue", "bart:grey", "bart:orange", "bart:red", "bart:yellow"]);
        await expect.poll(() => trainsOn(page, "bart:green")).toBe(0);
        expect(await trainsOn(page, "bart:red")).toBeGreaterThan(0);
        expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), LINES_KEY))!)).toEqual(["bart:green"]);
        // Not the usual set now: the way back shows.
        await expect(page.getByRole("button", { name: "Show the usual systems" })).toBeVisible();

        // A reload keeps the set.
        await page.reload();
        await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
        await openBart(page, phone);
        expect(await pressed(page)).toEqual(["true", "false", "true", "true", "true", "true"]);
        await expect.poll(() => drawnLines(page)).toEqual(["bart:blue", "bart:grey", "bart:orange", "bart:red", "bart:yellow"]);

        // The other five off one by one: the last switches BART off, and its chips stay, unpressed and pressable.
        for (const line of ["Blue", "Grey", "Orange", "Red"]) {
          await chip(page, line).click();
          await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "true");
        }
        await chip(page, "Yellow").click();
        await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "false");
        await expect(head(page)).toContainText("Off · 6 lines");
        expect(await pressed(page)).toEqual(BART.map(() => "false"));
        await expect(chips(page).first()).toBeEnabled();
        await expect.poll(() => drawnLines(page)).toEqual([]);

        // Green on from there: BART on, with Green alone.
        await chip(page, "Green").click();
        await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "true");
        expect(await pressed(page)).toEqual(["false", "true", "false", "false", "false", "false"]);
        await expect(head(page)).toContainText("1 of 6 lines · 8 trains");
        await expect.poll(() => drawnLines(page)).toEqual(["bart:green"]);

        // BART's own switch: off, then on with every line.
        await bartSwitch(page).click();
        await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "false");
        await bartSwitch(page).click();
        await expect(bartSwitch(page)).toHaveAttribute("aria-checked", "true");
        expect(await pressed(page)).toEqual(BART.map(() => "true"));
        await expect.poll(() => drawnLines(page)).toHaveLength(6);
        await expect(page.getByRole("button", { name: "Show the usual systems" })).toHaveCount(0);
      });

      test("the Bay pane runs: the picked card, On the map, Caltrain trains now with the link to Lines, the stations", async ({ page }) => {
        await open(page, "/map/?train=614");
        const order = await page.evaluate(() => {
          const pane = document.getElementById("map-pane")!;
          const at = (sel: string) => {
            const el = pane.querySelector(sel);
            return el ? [...pane.querySelectorAll("*")].indexOf(el) : -1;
          };
          return [at('[aria-label="The train you picked"]'), at("#bay-systems"), at("#bay-trains"), at("[data-lines-link]"), at("#bay-stations")];
        });
        expect(order.every((i) => i >= 0), JSON.stringify(order)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
      });

      test("axe is clean with BART's card open and some lines off", async ({ page }) => {
        await open(page);
        await openBart(page, phone);
        await chip(page, "Green").click();
        await chip(page, "Red").click();
        await expect(head(page)).toContainText("4 of 6 lines");
        await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
        const result = await new AxeBuilder({ page }).include("#map-pane").withTags(WCAG).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    });
  }
}

test.describe("line switches by keyboard", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("from the Systems switches into BART's card: a line off and on, every step visible, each chip named with its state", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const visible = () => page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a) return false;
      const r = a.getBoundingClientRect();
      return a.matches(":focus-visible") && a.checkVisibility({ visibilityProperty: true }) && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
    });
    // On the map's heading, Caltrain's switch (its head is words: one line, no chips), then BART's head: Enter opens it.
    await expect(head(page)).toHaveCount(1);
    await page.locator("#bay-systems").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(head(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(card(page)).toHaveAttribute("data-state", "open");
    await expect(chips(page)).toHaveCount(6);
    // Head, switch, then the chips in order.
    await page.keyboard.press("Tab");
    await expect(bartSwitch(page)).toBeFocused();
    expect(await visible()).toBe(true);
    await page.keyboard.press("Tab");
    await expect(chip(page, "Blue")).toBeFocused();
    expect(await visible()).toBe(true);
    await page.keyboard.press("Tab");
    await expect(chip(page, "Green")).toBeFocused();
    expect(await visible()).toBe(true);
    // What a screen reader hears: a toggle button, its name and its state.
    await expect(chip(page, "Green")).toHaveAccessibleName("BART Green line, shown");
    await expect(chip(page, "Green")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Space");
    await expect(chip(page, "Green")).toHaveAttribute("aria-pressed", "false");
    await expect(chip(page, "Green")).toHaveAccessibleName("BART Green line, hidden");
    await expect(chip(page, "Green")).toBeFocused();
    expect(await visible()).toBe(true);
    await expect.poll(() => drawnLines(page)).not.toContain("bart:green");
    await page.keyboard.press("Enter");
    await expect(chip(page, "Green")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "Green")).toBeFocused();
    await expect.poll(() => drawnLines(page)).toContain("bart:green");
  });

  test("a picked train whose line is switched off is let go, and the pane says so once", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973456");
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    await openBart(page, false);
    await chip(page, "Green").click();
    await expect(badge).toBeHidden();
    await expect(page.locator("[data-pick-said]")).toHaveText("BART’s Green line is off, so its train is no longer followed.");
    expect(new URL(page.url()).searchParams.get("train")).toBeNull();
  });

  test("blocked or odd storage gives every line on, and an id the data has lost is dropped", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify(["bart:purple", "bart:red", 7])), LINES_KEY);
    await open(page);
    await openBart(page, false);
    expect(await pressed(page)).toEqual(["true", "true", "true", "true", "false", "true"]);
    await expect(head(page)).toContainText("5 of 6 lines");
  });
});
