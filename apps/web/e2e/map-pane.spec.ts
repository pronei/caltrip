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

// Switching systems: what the pane says (WP23's third pass, boards 79, 80 and 82). A status line under the cards when
// one system or none is on, "Show the usual systems" whenever the set isn't the usual four, the count on the Systems
// button (and, put away, on the pane's own), and the picked train let go when its system is switched off.
const SYSTEMS_KEY = "caltrip.mapSystems";
const ALONE = "Only BART is on, so each of its lines is drawn in its own colour. Switch another system on and each system goes back to one colour.";
const NONE = "Every system is off. The map shows streets and water only.";
const sw = (page: Page, name: string) => page.getByRole("switch", { name: `${name} on the map` });
const statusLine = (page: Page) => page.locator("section[aria-labelledby='bay-systems'] [role='status']");
const usualButton = (page: Page) => page.getByRole("button", { name: "Show the usual systems" });

test.describe("which systems are on, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("down to one system: the status line and the way back; the way back restores the four and takes both away", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await expect(statusLine(page)).toHaveText("");
    await expect(usualButton(page)).toHaveCount(0);
    for (const name of ["Caltrain", "VTA light rail", "Muni Metro"]) await sw(page, name).click();
    await expect(statusLine(page)).toHaveText(ALONE);
    await expect(usualButton(page)).toBeVisible();
    await usualButton(page).click();
    for (const name of ["Caltrain", "BART", "VTA light rail", "Muni Metro"]) await expect(sw(page, name)).toHaveAttribute("aria-checked", "true");
    for (const name of ["Ferries", "Regional rail"]) await expect(sw(page, name)).toHaveAttribute("aria-checked", "false");
    await expect(statusLine(page)).toHaveText("");
    await expect(usualButton(page)).toHaveCount(0);
    expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SYSTEMS_KEY))!)).toEqual({ caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false });
  });

  test("all six off: the none-on line, the map still moves, and the choice survives a reload", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, "/map/", { network: NETWORK });
    for (const name of ["Caltrain", "BART", "VTA light rail", "Muni Metro"]) await sw(page, name).click();
    await expect(statusLine(page)).toHaveText(NONE);
    await expect(usualButton(page)).toBeVisible();
    await expect(page.locator("[data-trains]")).toContainText("Caltrain is switched off.");
    await settled(page);
    const zoom = Number(await page.locator(shell).getAttribute("data-zoom"));
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(async () => Number(await page.locator(shell).getAttribute("data-zoom"))).toBeGreaterThan(zoom + 0.5);
    await page.reload();
    await settled(page);
    for (const name of ["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"]) await expect(sw(page, name)).toHaveAttribute("aria-checked", "false");
    await expect(statusLine(page)).toHaveText(NONE);
    expect(errors).toEqual([]);
  });

  test("switching off the picked train's system lets the train go, and the pane says so once", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133", { network: NETWORK });
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    await sw(page, "BART").click();
    await expect(badge).toBeHidden();
    await expect(page.locator("[data-pick-said]")).toHaveText("BART is off, so its train is no longer followed.");
    await expect(page.locator("[role='status'][data-pick-said]")).toHaveCount(1);
    await expect(page.locator('[aria-label="The train you picked"]')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("train")).toBeNull();
    // Back on, the train stays let go.
    await sw(page, "BART").click();
    await page.waitForTimeout(300);
    await expect(badge).toBeHidden();
  });

  test("put away, the pane's button carries the count; open, it doesn't", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await sw(page, "Ferries").click();
    await expect(page.getByRole("button", { name: "Hide panel", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Hide panel" }).click();
    const button = page.getByRole("button", { name: "Show panel. Systems, 5 of 6 on the map", exact: true });
    await expect(button).toBeVisible();
    await expect(button.locator("[data-tip]")).toHaveText("Show panel · Systems · 5 of 6");
  });

  test("the Area's chips have the same way back", async ({ page }) => {
    await open(page, "/map/millbrae/", { network: NETWORK });
    const area = page.locator("section[aria-labelledby='area-systems']");
    await expect(area.getByRole("button", { name: "Show the usual systems" })).toHaveCount(0);
    const ferries = area.getByRole("button", { name: "Ferries", exact: true });
    await ferries.click();
    await expect(ferries).toHaveAttribute("aria-pressed", "true");
    await area.getByRole("button", { name: "Show the usual systems" }).click();
    await expect(ferries).toHaveAttribute("aria-pressed", "false");
    await expect(area.getByRole("button", { name: "Show the usual systems" })).toHaveCount(0);
  });
});

/**
 * The rider zooms out two steps: the camera is theirs from now, and the snap to the station lets go, so the pane is
 * the Bay's, with the systems' cards.
 */
async function nudge(page: Page) {
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Zoom out" }).click();
    await settled(page);
  }
  await expect(page.locator(shell)).toHaveAttribute("data-snapped", "");
}

test.describe("a switch and the camera, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("after the rider moves the map, switching a far system on doesn't move it and offers the way there", async ({ page }) => {
    await open(page, "/map/gilroy/"); await nudge(page);
    const before = await page.locator("[data-zoom]").getAttribute("data-zoom");
    await page.getByRole("switch", { name: "Ferries on the map" }).click();
    await expect(page.locator("[data-zoom]")).toHaveAttribute("data-zoom", before!);
    await expect(page.getByText("Off screen")).toBeVisible();
    // Only the system just switched on: BART, VTA and Muni are out of view too, but the rider didn't ask for them.
    await expect(page.getByRole("button", { name: "Show it" })).toHaveCount(1);
    await page.getByRole("button", { name: "Show it" }).click(); await settled(page);
    await expect(page.getByText("Off screen")).toBeHidden();
    // The camera is still the rider's: a switch now leaves it where "Show it" put it.
    const shown = await page.locator("[data-zoom]").getAttribute("data-zoom");
    await sw(page, "Regional rail").click();
    await settled(page);
    await expect(page.locator("[data-zoom]")).toHaveAttribute("data-zoom", shown!);
  });

  test("the way there goes when its system is switched off, and isn't offered for a system already in view", async ({ page }) => {
    await open(page, "/map/gilroy/"); await nudge(page);
    await sw(page, "Ferries").click();
    await expect(page.getByText("Off screen")).toBeVisible();
    await sw(page, "Ferries").click();
    await expect(page.getByText("Off screen")).toHaveCount(0);
    // Caltrain runs through Gilroy: off and on again, it is in view.
    await sw(page, "Caltrain").click();
    await sw(page, "Caltrain").click();
    await expect(page.getByText("Off screen")).toHaveCount(0);
  });

  test("at Bay, untouched, every switch re-frames: down to one, to none, and back to the usual systems", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    // The camera to a few metres: the framings for one system, none and the usual four differ by little in zoom.
    const zoom = () => page.evaluate(() => { const m = (window as unknown as W).__caltripMap, c = m.getCenter(); return [c.lng.toFixed(4), c.lat.toFixed(4), m.getZoom().toFixed(2)].join(" "); });
    const usual = await zoom();
    for (const name of ["BART", "VTA light rail", "Muni Metro"]) await sw(page, name).click();
    await settled(page);
    const caltrainAlone = await zoom();
    expect(caltrainAlone).not.toBe(usual);
    await sw(page, "Caltrain").click();
    await settled(page);
    expect(await zoom()).not.toBe(caltrainAlone);
    await usualButton(page).click();
    await settled(page);
    expect(await zoom()).toBe(usual);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    await expect(page.getByText("Off screen")).toHaveCount(0);
  });
});

for (const theme of ["light", "dark"] as const) {
  test.describe(`a system switched on out of view (${theme})`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: theme });

    test("its card passes axe", async ({ page }) => {
      await open(page, "/map/gilroy/"); await nudge(page);
      await sw(page, "Ferries").click();
      await expect(page.getByText("Off screen")).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  });
}

test.describe("which systems are on, on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the Systems button carries the count, in words a screen reader hears", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    const button = page.locator("button[data-systems-button]");
    await expect(button).toHaveText("Systems");
    await expect(button).toHaveAccessibleName("Systems");
    await button.click();
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    await sw(page, "Ferries").click();
    // 390 is too narrow for the whole of it beside the title: the count alone shows; the name says it all.
    await expect.poll(() => button.evaluate((b: HTMLElement) => b.innerText.trim())).toBe("5 of 6");
    await expect(button).toHaveAccessibleName("Systems, 5 of 6 on the map");
    // The way back sits at the foot of On the map, reachable at half height.
    await expect(usualButton(page)).toBeVisible();
    await usualButton(page).click();
    await expect(button).toHaveAccessibleName("Systems");
  });
});

test.describe("the Systems button stays on screen", () => {
  const D = { caltrain: true, bart: true, vta: true, muni: true, ferry: false, rail: false };
  const OFF = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
  const SETS: [string, object, string, string][] = [
    ["the usual four", D, "Systems", "Systems"],
    ["5 of 6", { ...D, ferry: true }, "5 of 6", "Systems · 5 of 6"],
    ["1 of 6", { ...OFF, bart: true }, "1 of 6", "Systems · 1 of 6"],
    ["none on", OFF, "none on", "Systems · none on"],
  ];
  /** The button's visible words and where it sits against the viewport and the title pill. */
  const measure = (page: Page) => page.locator("button[data-systems-button]").evaluate((b: HTMLElement) => {
    const r = b.getBoundingClientRect(), title = b.parentElement!.querySelector('[class*="_title_"]')!.getBoundingClientRect();
    const margin = parseFloat(getComputedStyle(b.parentElement!).right);
    return { text: b.innerText.replace(/\s+/g, " ").trim(), right: innerWidth - r.right, gap: r.left - title.right, margin };
  });
  for (const width of [390, 430]) {
    test.describe(`${width} wide`, () => {
      test.use({ viewport: { width, height: 844 } });
      for (const [name, set, narrow, full] of SETS) {
        test(`${name}: inside the header's margin, clear of the title`, async ({ page }) => {
          await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SYSTEMS_KEY, JSON.stringify(set)]);
          await open(page, "/map/", { network: NETWORK });
          // The longest title the live-data age gives here.
          await page.locator('header [class*="_age_"] > span:last-child').evaluate((e) => (e.textContent = "Live · 10 min ago"));
          const m = await measure(page);
          expect(m.text).toBe(width === 390 ? narrow : full);
          expect(m.right).toBeGreaterThanOrEqual(m.margin - 0.5);
          expect(m.gap).toBeGreaterThanOrEqual(8);
        });
      }
    });
  }
});

test.describe("the pane says what was picked", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  /** Every text the pick's region takes, in order, from now on. */
  const watch = (page: Page) => page.evaluate(() => {
    const el = document.querySelector("[data-pick-said]")!;
    const seen: string[] = [];
    (window as unknown as { __said: string[] }).__said = seen;
    new MutationObserver(() => seen.push(el.textContent ?? "")).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const said = (page: Page) => page.evaluate(() => (window as unknown as { __said: string[] }).__said);
  type Drawn = { id: string; system: string; at: LngLat };
  type M = { __caltripTrains(): Drawn[]; __caltripMap: { project(p: LngLat): { x: number; y: number }; getContainer(): HTMLElement } };
  /** A system's trains on screen, each 30px clear of every other mark and on the map's canvas, so a tap is its alone. */
  const clearOf = (page: Page, system: string) => page.evaluate((system) => {
    const w = window as unknown as M;
    const box = w.__caltripMap.getContainer().getBoundingClientRect();
    const at = (d: Drawn) => w.__caltripMap.project(d.at);
    const all = w.__caltripTrains();
    return all.filter((d) => d.system === system).flatMap((d) => {
      const p = at(d), x = box.left + p.x, y = box.top + p.y;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight || document.elementFromPoint(x, y)?.tagName !== "CANVAS") return [];
      return all.some((o) => o.id !== d.id && Math.hypot(at(o).x - p.x, at(o).y - p.y) < 30) ? [] : [{ id: d.id, x, y }];
    });
  }, system);

  test("a pick and a stop each change the region once, and trains moving change nothing", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await expect(page.locator("[data-pick-said]")).toHaveText("");
    await watch(page);
    const row = page.locator("[data-trains] button[data-train-row]").first();
    const n = await row.getAttribute("data-train-row");
    await row.click();
    await expect.poll(() => said(page)).toHaveLength(1);
    const following = (await said(page))[0];
    expect(following).toMatch(new RegExp(`^Following (south|north)bound [A-Z][A-Za-z ]+ ${n}$`));
    await page.clock.runFor(30_000);
    await page.getByRole("button", { name: `Stop following the ${n}` }).click();
    await page.clock.runFor(30_000);
    await expect.poll(() => said(page)).toEqual([following, `Stopped following the ${n}`]);
  });

  test("two BART trains picked in turn are each said, though the words are the same", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    const targets = await clearOf(page, "bart");
    expect(targets.length, "two BART trains clear of the rest").toBeGreaterThanOrEqual(2);
    await watch(page);
    await page.mouse.click(targets[0].x, targets[0].y);
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe(targets[0].id);
    await page.mouse.click(targets[1].x, targets[1].y);
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe(targets[1].id);
    await page.getByRole("button", { name: "Stop following this train" }).click();
    await expect.poll(() => said(page)).toEqual(["Following a BART train", "Following a BART train", "Stopped following this train"]);
  });

  test("with the pane away, a train tapped on the map is still said, outside the inert pane", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await page.getByRole("button", { name: "Hide panel" }).click();
    await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
    await watch(page);
    const mark = page.locator("button[data-train]").first();
    const n = await mark.getAttribute("data-train");
    await mark.evaluate((b: HTMLButtonElement) => b.click());
    await expect(page.locator("[data-pick-said]")).toHaveText(new RegExp(`^Following (south|north)bound [A-Z][A-Za-z ]+ ${n}$`));
    expect(await page.locator("[data-pick-said]").evaluate((el) => el.closest("[inert]") === null)).toBe(true);
  });

  test("a pick that has left the view is let go when its system is switched off", async ({ page }) => {
    await open(page, "/map/?train=bart%3Agone", { network: NETWORK });
    await expect(page.getByText("That train isn't on the map right now.").filter({ visible: true }).first()).toBeVisible();
    await watch(page);
    await sw(page, "BART").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBeNull();
    await expect(page.locator('[aria-label="The train you picked"]')).toHaveCount(0);
    await expect.poll(() => said(page)).toEqual(["BART is off, so its train is no longer followed."]);
  });

  test("a pick the page opens with says nothing", async ({ page }) => {
    await open(page, "/map/?train=614", { network: NETWORK });
    await expect(page.locator('[aria-label="The train you picked"]')).toBeVisible();
    await expect(page.locator("[data-pick-said]")).toHaveText("");
  });

  test("a system switched off says that, not Stopped following", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133", { network: NETWORK });
    await watch(page);
    await sw(page, "BART").click();
    await expect(page.locator("[data-pick-said]")).toHaveText("BART is off, so its train is no longer followed.");
    await expect.poll(() => said(page)).toEqual(["BART is off, so its train is no longer followed."]);
  });
});

for (const theme of ["light", "dark"] as const) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test.describe(`only BART on, ${viewport.width}px (${theme})`, () => {
      test.use({ viewport, colorScheme: theme });

      test("passes axe", async ({ page }) => {
        await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ caltrain: false, bart: true, vta: false, muni: false, ferry: false, rail: false })), SYSTEMS_KEY);
        await open(page, "/map/", { network: NETWORK });
        if (viewport.width < 900) await page.locator("button[data-systems-button]").click();
        await expect(statusLine(page)).toHaveText(ALONE);
        await expect(usualButton(page)).toBeVisible();
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    });
  }
}
