// The desktop's side pane put away (WP23, boards 47 to 50 and 71): one button on top of the controls column hides
// and shows it; the map keeps the same place in the middle of what is visible (Bay re-frames for the wider map); the
// pane is inert while away; a picked train keeps a floating glance that opens the pane at its card; the choice is kept
// on the device and applied before first paint; below 900px and in the Station view there is no pane to put away.
// Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { NETWORK } from "./fixtures/marks";
import { EVENING, routeLive } from "./live";

type LngLat = [number, number];
type W = Window & { __caltripMap: { isMoving(): boolean; getZoom(): number; getCenter(): { lng: number; lat: number }; project(p: LngLat): { x: number; y: number } } };
const corridor = JSON.parse(readFileSync(new URL("../src/map/data/corridor.json", import.meta.url), "utf8")) as { stations: { id: string; at: LngLat }[] };
const at = (id: string) => corridor.stations.find((s) => s.id === id)!.at;
const shell = '[class*="_shell_"]';
const PANE_KEY = "caltrip.mapPane";

/** goto, then the map up (as map-chrome.spec.ts waits for it), with the network view's trains when given. */
async function open(page: Page, path: string, views: Record<string, unknown> = {}) {
  await page.clock.install({ time: EVENING });
  await routeLive(page, views);
  await page.goto(path);
  await settled(page);
}

/** The map up and still: no move under way, and a frame for the controller to place the chips. */
async function settled(page: Page) {
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await page.waitForFunction(() => !(window as unknown as W).__caltripMap.isMoving());
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** A station's point on the screen, from the middle of the map left of the pane (the whole width once it is away). */
const offsetFromVisibleCentre = (page: Page, id: string) => page.evaluate((p) => {
  const q = (window as unknown as W).__caltripMap.project(p);
  const pane = document.querySelector("#map-pane > section")!.getBoundingClientRect();
  return { x: q.x - Math.min(pane.left, innerWidth) / 2, y: q.y - innerHeight / 2 };
}, at(id));

const inPane = (page: Page) => page.evaluate(() => Boolean(document.getElementById("map-pane")?.contains(document.activeElement)));

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("putting the pane away keeps the same place in the middle, loses no control, and survives a reload", async ({ page }) => {
    await open(page, "/map/millbrae/");
    const before = await offsetFromVisibleCentre(page, "millbrae");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await settled(page);
    const after = await offsetFromVisibleCentre(page, "millbrae");
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2);
    for (const name of ["Show panel", "Show where I am", "Zoom in", "Zoom out"]) await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
    await page.reload();
    await settled(page);
    await expect(page.getByRole("button", { name: "Show panel" })).toHaveAttribute("aria-expanded", "false");
  });

  test("narrowing below 900px while the pane is away brings the sheet back", async ({ page }) => {
    await open(page, "/map/");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("#map-pane")).not.toHaveAttribute("inert", "");
    await expect(page.getByRole("button", { name: /panel/ })).toHaveCount(0);
    await expect(page.locator("#map-pane > section")).toBeInViewport();
    // And wide again: the choice still holds.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
    await expect(page.getByRole("button", { name: "Show panel" })).toBeVisible();
  });

  test("away with a train picked, the glance floats and opens the pane at the train", async ({ page }) => {
    await open(page, "/map/?train=614", { network: NETWORK });
    await page.getByRole("button", { name: "Hide panel" }).click();
    await page.locator("[data-floating-glance]").click();
    await expect(page.getByRole("button", { name: "Hide panel" })).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[aria-label="The train you picked"]')).toBeFocused();
  });

  test("the button sits just before the pane in the tab order, and Tab never enters the pane while it is away", async ({ page }) => {
    await open(page, "/map/");
    const button = page.getByRole("button", { name: "Hide panel" });
    await expect(button).toHaveAttribute("aria-controls", "map-pane");
    await button.focus();
    await page.keyboard.press("Tab");
    expect(await inPane(page)).toBe(true);

    await button.focus();
    await page.keyboard.press("Enter");
    const show = page.getByRole("button", { name: "Show panel" });
    await expect(show).toBeFocused();
    await expect(show).toHaveAttribute("aria-expanded", "false");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      expect(await inPane(page), `Tab ${i + 1} from Show panel`).toBe(false);
    }
    await expect(page.locator("#map-pane > section")).toBeHidden();
  });

  test("at Bay, putting the pane away re-frames Bay for the wider map: same zoom, still Bay", async ({ page }) => {
    await open(page, "/map/");
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    const zoom = await page.evaluate(() => (window as unknown as W).__caltripMap.getZoom());
    await page.getByRole("button", { name: "Hide panel" }).click();
    await settled(page);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    // The ring fills the map's height either way: only the middle moves.
    expect(await page.evaluate(() => (window as unknown as W).__caltripMap.getZoom())).toBeCloseTo(zoom, 2);
    // And back: Show panel brings the pane and the same framing.
    await page.getByRole("button", { name: "Show panel" }).click();
    await settled(page);
    await expect(page.locator("#map-pane")).not.toHaveAttribute("inert");
    await expect(page.locator("#map-pane > section")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
  });

  test("the button's name shows beside it as a tip on a rest", async ({ page }) => {
    await open(page, "/map/");
    const button = page.getByRole("button", { name: "Hide panel" });
    const tip = button.locator("[data-tip]");
    await expect(tip).toBeHidden();
    await button.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText("Hide panel");
    const b = (await button.boundingBox())!, t = (await tip.boundingBox())!;
    expect(Math.round(b.x - (t.x + t.width))).toBe(8);
  });

  test("a train picked on the map while the pane is away floats its glance; closing the pick from the pane returns focus to the pane's button", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await page.getByRole("button", { name: "Hide panel" }).click();
    await expect(page.locator("[data-floating-glance]")).toHaveCount(0);
    await page.locator('button[data-train="614"]').evaluate((b: HTMLButtonElement) => b.click());
    await expect(page.locator("[data-floating-glance]")).toContainText("614");
    await page.locator("[data-floating-glance]").click();
    await expect(page.locator('[aria-label="The train you picked"]')).toBeFocused();
    await page.getByRole("button", { name: "Stop following the 614" }).click();
    await expect(page.getByRole("button", { name: "Hide panel" })).toBeFocused();
    await expect(page.locator("[data-floating-glance]")).toHaveCount(0);
  });

  test("put away, with the island here, the pane stays away past the head's wait", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    // The page's clock drives the head script's timer too: it is installed before the page's first script.
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/");
    await expect(page.locator("html")).toHaveAttribute("data-map-island", "");
    await page.clock.runFor(6_000);
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await expect(page.locator("#map-pane > section")).toBeHidden();
    await expect(page.getByRole("button", { name: "Show panel" })).toBeVisible();
  });

  test("widening past 900px with the pane put away and focus in the sheet sends focus to the pane's button", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/map/");
    await page.getByRole("button", { name: "Show more of the sheet" }).click();
    const millbrae = page.getByRole("navigation", { name: "Stations, San Francisco to Gilroy" }).getByRole("link", { name: /^Millbrae/ });
    await millbrae.focus();
    await expect(millbrae).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
    await expect(page.getByRole("button", { name: "Show panel" })).toBeFocused();
  });

  test("a train that isn't on the line: the floating glance says to open the panel", async ({ page }) => {
    await open(page, "/map/?train=9999");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await expect(page.locator("[data-floating-glance]")).toContainText("Open the panel to stop following it");
  });

  test("put away, the Station view keeps its sheet, and the way back to Bay frames the wide map", async ({ page }) => {
    // Narrower, so Bay's framing depends on the width the pane leaves.
    await page.setViewportSize({ width: 1000, height: 900 });
    await open(page, "/map/");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await settled(page);
    const zoom = () => page.evaluate(() => (window as unknown as W).__caltripMap.getZoom());
    const wide = await zoom();
    const views = page.getByRole("navigation", { name: "Map views" });
    await views.getByRole("link", { name: "Station", exact: true }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "station");
    await expect(page.locator('section[class*="_sheet_"]')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /panel/ })).toHaveCount(0);
    await views.getByRole("link", { name: "Bay", exact: true }).click();
    await settled(page);
    await expect(page.getByRole("button", { name: "Show panel" })).toBeVisible();
    expect(await zoom()).toBeCloseTo(wide, 2);
  });

  test("the Station view has no pane button, and a pane put away doesn't hide its sheet", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/palo-alto/platforms/");
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await expect(page.locator('section[class*="_sheet_"]')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /panel/ })).toHaveCount(0);
  });
});

test.describe("a wide screen whose island's script is late or never comes", () => {
  // The service worker the page registers would fetch Astro's retry past page.route.
  test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });

  test("put away, the pane is away from the first paint; if the island's script never comes, it shows again at 5 s", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    // The island's entry never arrives (nor Astro's retry a second later, with ?astro-retry): what shows is the
    // server's page and the head's one line. The page's clock, held, drives the head script's timer.
    await page.route(/\/_astro\/BayMapBay\.[^/?]*\.js(\?|$)/, (route) => route.abort());
    await page.clock.install({ time: EVENING });
    await page.clock.pauseAt(EVENING.getTime() + 1_000);
    await page.goto("/map/");
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await page.clock.runFor(4_900);
    await expect(page.locator("#map-pane > section")).toBeHidden();
    // Nothing could bring it back, so the head's script does: the lists and their links are the page's.
    await page.clock.runFor(200);
    await expect(page.locator("#map-pane > section")).toBeInViewport();
    await expect(page.locator("astro-island[ssr]")).toHaveCount(1);
    await expect(page.locator("html")).not.toHaveAttribute("data-map-pane");
    const millbrae = page.getByRole("navigation", { name: "Stations, San Francisco to Gilroy" }).getByRole("link", { name: /^Millbrae/ });
    await millbrae.focus();
    await expect(millbrae).toBeFocused();
    await expect(millbrae).toHaveAttribute("href", "/map/millbrae/");
  });

  test("the head's wait counts only while the page is visible: hidden past it, the pane stays away, and in front the island keeps it away", async ({ page }) => {
    await page.addInitScript((k) => {
      localStorage.setItem(k, "away");
      // A tab opened in the background (or prerendered), until the test brings it to the front.
      let hidden = true;
      Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => hidden });
      Object.assign(window, { toFront: () => { hidden = false; document.dispatchEvent(new Event("visibilitychange")); } });
    }, PANE_KEY);
    // A hidden tab doesn't hydrate a client:visible island (it gets no IntersectionObserver callbacks): its entry is
    // held until the tab comes to the front.
    let release!: () => void;
    const inFront = new Promise<void>((done) => (release = done));
    await page.route(/\/_astro\/BayMapBay\.[^/?]*\.js(\?|$)/, async (route) => {
      await inFront;
      await route.continue();
    });
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/", { waitUntil: "domcontentloaded" });
    await page.clock.runFor(6_000);
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await expect(page.locator("#map-pane > section")).toBeHidden();
    await page.evaluate(() => (window as unknown as { toFront(): void }).toFront());
    release();
    await expect(page.locator("html")).toHaveAttribute("data-map-island", "");
    await page.clock.runFor(6_000);
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await expect(page.locator("#map-pane > section")).toBeHidden();
    await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Show panel" })).toBeVisible();
  });
});

for (const theme of ["light", "dark"] as const) {
  test.describe(`put away, a train picked (${theme})`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: theme });

    test("passes axe", async ({ page }) => {
      await open(page, "/map/?train=614", { network: NETWORK });
      await page.getByRole("button", { name: "Hide panel" }).click();
      await settled(page);
      await expect(page.locator("[data-floating-glance]")).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  });
}
