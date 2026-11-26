// The station bar's pickers on Plan, in a real browser against the built site: a sheet on a phone and a popover from
// 960px, the keyboard map, the swap rule, place names sent to Stations, and the native select without script.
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
