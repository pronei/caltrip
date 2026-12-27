// The desktop's side pane put away (WP23, boards 47 to 50 and 71): one button on top of the controls column hides
// and shows it; the map keeps the same place in the middle of what is visible (Bay re-frames for the wider map); the
// pane is inert while away; a picked train keeps a floating glance that opens the pane at its card; the choice is kept
// on the device and applied before first paint; below 900px and in the Station view there is no pane to put away.
// Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { EVENING_NETWORK as NETWORK } from "./fixtures/marks";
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

  test("putting the pane away keeps the same place in the middle, loses no control, and survives a reload", { tag: "@core" }, async ({ page }) => {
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

  test("narrowing below 900px while the pane is away brings the sheet back", { tag: "@core" }, async ({ page }) => {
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

  test("the button sits just before the pane in the tab order, and Tab never enters the pane while it is away", { tag: "@core" }, async ({ page }) => {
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

  test("a train picked on the map while the pane is away floats its glance; closing the pick from the pane returns focus to the pane's button", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await page.getByRole("button", { name: "Hide panel" }).click();
    await expect(page.locator("[data-floating-glance]")).toHaveCount(0);
    await page.locator('button[data-train="614"]').evaluate((b: HTMLButtonElement) => b.click());
    await expect(page.locator("[data-floating-glance]")).toContainText("614");
    await page.locator("[data-floating-glance]").click();
    await expect(page.locator('[aria-label="The train you picked"]')).toBeFocused();
    await page.getByRole("button", { name: "Stop following train 614" }).click();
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

  test("a train that isn't on the line: the floating glance says to close its card in the panel", async ({ page }) => {
    await open(page, "/map/?train=9999");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await expect(page.locator("[data-floating-glance]")).toContainText("Close its card in the panel to stop following it");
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

// A pane toggle while a shortcut's Glide is still running (#239): the controller re-aims the move with the new padding
// (controller.ts › repad), so the camera lands where the page says it is, not where it was mid-flight.
test.describe("a pane toggle during a shortcut's Glide, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });

  for (const [from, press] of [["open", "Hide panel"], ["away", "Show panel"]] as const) {
    test(`${press} while Area's Glide runs: the camera still lands on the Area's station`, async ({ page }) => {
      if (from === "away") await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
      await open(page, "/map/");
      const area = page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Area", exact: true });
      const id = (await area.getAttribute("href"))!.split("/")[2];
      // Area, then the pane's button as its Glide starts: in one task in the page, so a busy machine (software WebGL,
      // slow frames) can't let the Glide end first. Whether it was running is the precondition.
      const moving = await page.evaluate((name) => {
        [...document.querySelectorAll<HTMLElement>('nav[aria-label="Map views"] a')].find((a) => a.textContent?.trim() === "Area")!.click();
        const was = (window as unknown as W).__caltripMap.isMoving();
        document.querySelector<HTMLElement>(`button[aria-label^="${name}"]`)!.click();
        return was;
      }, press);
      expect(moving, "the Glide was running").toBe(true);
      await settled(page);
      await expect(page.locator(shell)).toHaveAttribute("data-snapped", id);
      await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "area");
      // The camera's centre (the middle of the padded, visible map) on the station, to the pixel.
      const px = await page.evaluate((p) => {
        const m = (window as unknown as W).__caltripMap, c = m.getCenter();
        const a = m.project([c.lng, c.lat]), b = m.project(p);
        return Math.hypot(a.x - b.x, a.y - b.y);
      }, at(id));
      expect(px, "the camera's centre is the station").toBeLessThanOrEqual(1);
    });
  }
});

test.describe("a wide screen whose island's script is late or never comes", () => {
  // The service worker the page registers would fetch Astro's retry past page.route.
  test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });

  test("put away, the pane is away from the first paint; if the island's script never comes, it shows again at 5 s", { tag: "@core" }, async ({ page }) => {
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

  test("a tab hidden past the wait and then brought to the front, its script never come, gets the pane back 5 s after it was shown", async ({ page }) => {
    await page.addInitScript((k) => {
      localStorage.setItem(k, "away");
      // A tab opened in the background, which the test brings to the front, sends back, and brings to the front again.
      let hidden = true;
      Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => hidden });
      Object.assign(window, { show: (v: boolean) => { hidden = !v; document.dispatchEvent(new Event("visibilitychange")); } });
    }, PANE_KEY);
    // The island's entry never arrives, so nothing but the head's script could bring the pane back.
    await page.route(/\/_astro\/BayMapBay\.[^/?]*\.js(\?|$)/, (route) => route.abort());
    await page.clock.install({ time: EVENING });
    await page.clock.pauseAt(EVENING.getTime() + 1_000);
    await page.goto("/map/");
    const pane = page.locator("#map-pane > section");
    const show = (visible: boolean) => page.evaluate((v) => (window as unknown as { show(v: boolean): void }).show(v), visible);
    // Hidden for far longer than the wait: it never started.
    await page.clock.runFor(30_000);
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await expect(pane).toBeHidden();
    // Shown: the wait starts then, not at load. Short of 5 s the pane is still away...
    await show(true);
    await page.clock.runFor(4_900);
    await expect(pane).toBeHidden();
    // ...and hidden again, the wait is dropped: whole minutes pass and the pane stays away.
    await show(false);
    await page.clock.runFor(60_000);
    await expect(page.locator("html")).toHaveAttribute("data-map-pane", "away");
    await expect(pane).toBeHidden();
    // Shown again, it starts over: 5 s from now, not from the first time.
    await show(true);
    await page.clock.runFor(4_900);
    await expect(pane).toBeHidden();
    await page.clock.runFor(200);
    await expect(pane).toBeInViewport();
    await expect(page.locator("html")).not.toHaveAttribute("data-map-pane");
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

// The pane going away under the focus, in the order that used to fail (BayMap.tsx › onPaneBlur): the browser restyles the
// pane hidden and drops the focus from a link in it in a task before the island hears the resize, so what arrives is a
// focusout to nothing from an element that is now hidden. Dispatched here, so it never depends on that race.
test.describe("a focusout to nothing from the pane, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const link = "#map-pane nav[data-stations] a";
  const focusout = (page: Page, related: boolean) => page.evaluate(([sel, related]) => {
    document.querySelector(sel as string)!.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: related ? document.body : null }));
  }, [link, related] as const);

  test("from a link in the hidden pane sends focus to the pane's button", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await open(page, "/map/");
    expect(await page.locator(link).first().evaluate((a) => getComputedStyle(a).visibility), "the pane is hidden").toBe("hidden");
    const show = page.getByRole("button", { name: "Show panel" });
    await expect(show).not.toBeFocused();
    await focusout(page, false);
    await expect(show).toBeFocused();
  });

  test("to another element leaves focus where it goes", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await open(page, "/map/");
    await focusout(page, true);
    await expect(page.getByRole("button", { name: "Show panel" })).not.toBeFocused();
  });

  test("from a link in the open pane, where focus has only gone to the page, doesn't pull it to the pane's button", async ({ page }) => {
    await open(page, "/map/");
    expect(await page.locator(link).first().evaluate((a) => getComputedStyle(a).visibility), "the pane is showing").toBe("visible");
    await focusout(page, false);
    await expect(page.getByRole("button", { name: "Hide panel" })).not.toBeFocused();
  });
});

// The pane's button takes focus as it mounts only while focus is still where the pane left it (#239, BayMap.tsx ›
// paneButtonRef). On a phone there is no pane button: a focusout to nothing from a link made hidden raises the flag, as
// the browser's drop does when a window widens past 900px before the island hears (above); the window then widens.
test.describe("the pane's button, mounting after the pane went away with focus", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const link = "#map-pane nav[data-stations] a";
  const dropFocus = (page: Page) => page.evaluate((sel) => {
    const a = document.querySelector<HTMLElement>(sel)!;
    a.focus();
    a.style.visibility = "hidden";
    a.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    a.style.visibility = "";
  }, link);

  test("with focus moved on meanwhile, it leaves focus there", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await open(page, "/map/");
    await expect(page.getByRole("button", { name: /panel/ })).toHaveCount(0);
    await dropFocus(page);
    const home = page.getByRole("link", { name: "Caltrip home" });
    await home.focus();
    await page.setViewportSize({ width: 1440, height: 900 });
    const show = page.getByRole("button", { name: "Show panel" });
    await expect(show).toBeVisible();
    await page.waitForTimeout(300);
    await expect(home).toBeFocused();
  });

  test("with focus nowhere, it takes focus", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    await open(page, "/map/");
    await dropFocus(page);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("button", { name: "Show panel" })).toBeFocused();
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

  test("all six off: the none-on line, the map still moves, and the choice survives a reload", { tag: "@core" }, async ({ page }) => {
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

  test("switching off the picked train's system lets the train go, and the pane says so once", { tag: "@core" }, async ({ page }) => {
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

  test("after the rider moves the map, switching a far system on doesn't move it and offers the way there", { tag: "@core" }, async ({ page }) => {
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
  for (const width of [390, 430, 460]) {
    test.describe(`${width} wide`, () => {
      test.use({ viewport: { width, height: 844 } });
      for (const [name, set, narrow, full] of SETS) {
        test(`${name}: inside the header's margin, clear of the title`, async ({ page }) => {
          await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SYSTEMS_KEY, JSON.stringify(set)]);
          await open(page, "/map/", { network: NETWORK });
          // The longest short words the live label takes here: the kept copy's (lib/sources.ts).
          await page.getByRole("button", { name: /Where this data comes from$/ }).evaluate((b) => {
            b.querySelector("span:not(.ct-motion)")!.textContent = "Last copy";
            b.nextElementSibling!.textContent = " · 12 min";
          });
          const m = await measure(page);
          expect(m.text).toBe(width < 460 ? narrow : full);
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

  test("a pick and a stop each change the region once, and trains moving change nothing", { tag: "@core" }, async ({ page }) => {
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
    await page.getByRole("button", { name: `Stop following train ${n}` }).click();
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

  test("with the pane away, a train tapped on the map is still said, outside the inert pane", { tag: "@core" }, async ({ page }) => {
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
    await expect(page.getByText("That train isn’t on the map right now.").filter({ visible: true }).first()).toBeVisible();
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

// Where focus goes when a pick is let go, and the pane's button before the map is up (the whole-branch review's C).
// One rule for "Stop following": the train's row in the pane's list when it has one; otherwise the heading the picked
// card's place goes to ("Caltrain trains now" on the Bay, "Caltrain from here" in an Area); when the floating glance
// opened the pane, its button. Never the page's body.
test.describe("focus when a pick is let go, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  const card = (page: Page) => page.locator('[aria-label="The train you picked"]');
  const onBody = (page: Page) => page.evaluate(() => document.activeElement === document.body);

  test("a Caltrain train's Stop following sends focus to its row in Caltrain trains now", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/?train=614", { network: NETWORK });
    await page.getByRole("button", { name: "Stop following train 614" }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator("[data-trains] button[data-train-row='614']")).toBeFocused();
    await expect(page.locator("[data-trains] button[data-train-row='614']")).toBeInViewport({ ratio: 1 });
  });

  test("a train with no row (another system's) sends focus to Caltrain trains now's heading", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133", { network: NETWORK });
    await page.getByRole("button", { name: "Stop following this train" }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("in an Area, a train not near the station sends focus to Caltrain from here's heading", async ({ page }) => {
    await open(page, "/map/gilroy/?train=bart%3A1973133", { network: NETWORK });
    await page.getByRole("button", { name: "Stop following this train" }).click();
    await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeFocused();
  });

  test("the pane button only while the floating glance opened the pane: brought back by its button, the row", async ({ page }) => {
    await open(page, "/map/?train=614", { network: NETWORK });
    const hide = page.getByRole("button", { name: "Hide panel" });
    // Put away and brought back by its own button: Stop following goes to the row, as with the pane never away.
    await hide.click();
    await page.getByRole("button", { name: /^Show panel/ }).click();
    await page.getByRole("button", { name: "Stop following train 614" }).click();
    await expect(page.locator("[data-trains] button[data-train-row='614']")).toBeFocused();
    // Through the floating glance: its button.
    await page.locator("[data-trains] button[data-train-row='614']").click();
    await hide.click();
    await page.locator("[data-floating-glance]").click();
    await expect(card(page)).toBeFocused();
    await page.getByRole("button", { name: "Stop following train 614" }).click();
    await expect(hide).toBeFocused();
    // That was this pick's: a new pick from the list, let go, goes to its row again.
    await page.locator("[data-trains] button[data-train-row='614']").click();
    await page.getByRole("button", { name: "Stop following train 614" }).click();
    await expect(page.locator("[data-trains] button[data-train-row='614']")).toBeFocused();
  });

  test("the floating glance with its mode not loaded sends focus to the pane's button, not the body", async ({ page }) => {
    // The Area's code never arrives: snapped, the pane says it couldn't load, and has no picked card to go to.
    await page.route(/\/_astro\/area\.[^/?]*\.js(\?|$)/, (route) => route.abort());
    await open(page, "/map/?train=614", { network: NETWORK });
    await page.getByRole("navigation", { name: "Stations, San Francisco to Gilroy" }).getByRole("link", { name: /^Millbrae/ }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "millbrae");
    await expect(page.locator("#map-pane")).toContainText("couldn't load here");
    await page.getByRole("button", { name: "Hide panel" }).click();
    await page.locator("[data-floating-glance]").click();
    await expect(page.getByRole("button", { name: "Hide panel" })).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("put away, the pane's button is there before the map is, and brings the pane back", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "away"), PANE_KEY);
    // MapLibre never arrives: the map's controller is held back.
    await page.route(/\/_astro\/controller\.[^/?]*\.js(\?|$)/, () => {});
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/");
    await expect(page.locator("html")).toHaveAttribute("data-map-island", "");
    await expect(page.locator("#map-pane > section")).toBeHidden();
    const show = page.getByRole("button", { name: /^Show panel/ });
    await expect(show).toBeVisible();
    await show.click();
    await expect(page.locator("#map-pane > section")).toBeInViewport();
    await expect(page.getByRole("button", { name: "Hide panel" })).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(`${shell}[class*="_ready_"]`)).toHaveCount(0);
  });

  test("a link-only quiet line under Change here has a 44px hit area round its 20px of text", async ({ page }) => {
    await open(page, "/map/millbrae/");
    const link = page.locator('[data-connecting] .ct-js-only [data-change-system="bart"] [data-change-quiet] a');
    await expect(link).toHaveText("BART timetable");
    // Only the link on its line.
    await expect(page.locator('[data-connecting] .ct-js-only [data-change-system="bart"] [data-change-quiet]')).toHaveText("BART timetable");
    const hit = await link.evaluate((a) => {
      // In the middle of the pane's own list, as a rider's wheel would put it (the shell never scrolls).
      let p = a.parentElement!;
      while (!/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement!;
      p.scrollTop += a.getBoundingClientRect().top - p.getBoundingClientRect().top - p.clientHeight / 2;
      const r = a.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 16), mid = Math.round(r.top + r.height / 2);
      const on = (y: number) => document.elementFromPoint(x, y)?.closest("a") === a;
      let top = mid, bottom = mid;
      while (on(top - 1) && mid - top < 60) top--;
      while (on(bottom + 1) && bottom - mid < 60) bottom++;
      return { text: r.height, hit: bottom - top + 1 };
    });
    expect(hit.text, "the link's own box is a line of text").toBeLessThan(30);
    expect(hit.hit, "its hit area").toBeGreaterThanOrEqual(44);
  });
});

// Two timetable links on a quiet line under Change here (#239): on one line as before; wrapped (a narrow window, a
// larger text size, a quiet sentence before them), each link's 44px hit area is its own. Narrowed in the page, since
// this week's words fit a phone's line.
test.describe("a quiet line with two timetable links, on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const quiet = '[data-connecting] .ct-js-only [data-change-system="rail"] [data-change-quiet]';

  test("side by side it is one 20px line; wrapped, each link's 44px hit area is clear of the other's", async ({ page }) => {
    await open(page, "/map/santa-clara/");
    await page.getByRole("button", { name: "Show more of the sheet" }).click();
    await page.getByRole("button", { name: "Show the whole sheet" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full");
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const line = page.locator(quiet);
    await expect(line).toHaveText("Capitol Corridor timetable · ACE timetable");
    const measure = () => line.evaluate((el) => {
      // In the middle of the sheet's list, as a rider's wheel would put it.
      let p = el.parentElement!;
      while (!/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement!;
      p.scrollTop += el.getBoundingClientRect().top - p.getBoundingClientRect().top - p.clientHeight / 2;
      const links = [...el.querySelectorAll("a")];
      return {
        height: el.getBoundingClientRect().height,
        links: links.map((a) => {
          const r = a.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 16), mid = Math.round(r.top + r.height / 2);
          const at = (y: number) => document.elementFromPoint(x, y)?.closest("a");
          let top = mid, bottom = mid;
          while (at(top - 1) === a && mid - top < 60) top--;
          while (at(bottom + 1) === a && bottom - mid < 60) bottom++;
          let clash = false;
          for (let y = mid - 22; y < mid + 22; y++) if (at(y) && at(y) !== a) clash = true;
          return { top: Math.round(r.top), text: r.height, hit: bottom - top + 1, clash };
        }),
      };
    });
    const one = await measure();
    expect(one.height, "one line").toBe(20);
    expect(one.links[0].top).toBe(one.links[1].top);
    // Narrowed so that ACE's link wraps under Capitol Corridor's.
    await line.evaluate((el) => (el.style.width = "200px"));
    const two = await measure();
    expect(two.links[1].top, "wrapped").toBeGreaterThan(two.links[0].top);
    for (const l of two.links) {
      expect(l.text, "a link is a line of text").toBeLessThan(30);
      expect(l.hit, "its hit area").toBeGreaterThanOrEqual(44);
      expect(l.clash, "no other link inside its 44px").toBe(false);
    }
  });
});

// Before its data comes, and for ever without script, the pane says what is on its way or what needs script: never
// that a train, a count or live data is absent when it can't know (the whole-branch review's B).
const UNKNOWN = ["No Caltrain trains", "0 trains", "No live data right now"];
test.describe("before its data comes, and without script", () => {
  test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  const head = (page: Page, id: string) => page.locator(`[data-system-card='${id}'] [data-head]`);
  // A system with several lines counts them before anything else (WP32): this week's network file's.
  const COUNTED: Record<string, string> = { bart: "6 lines", vta: "4 lines", muni: "6 lines" };
  const said = (id: string, words: string) => new RegExp(`, ${COUNTED[id]} · ${words}$`);

  test("the built Bay and Area pages assert no absence they can't know", async ({ request }) => {
    for (const path of ["/map/", "/map/millbrae/"]) {
      const html = await (await request.get(path)).text();
      for (const absent of UNKNOWN) expect(html, `${path}: ${absent}`).not.toContain(absent);
      expect(html, path).toContain("Loading the timetable…");
    }
    expect(await (await request.get("/map/")).text()).toContain("Getting live data…");
  });

  test("without script, the trains say they need it, and every key ends by saying live positions do", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    for (const path of ["/map/", "/map/millbrae/"]) {
      await page.goto(path);
      const said = await page.locator("#map-pane").innerText();
      for (const absent of [...UNKNOWN, "511 has none right now", "Loading the timetable…"]) expect(said, `${path}: ${absent}`).not.toContain(absent);
    }
    await page.goto("/map/");
    await expect(page.locator("[data-trains]")).toContainText("Train positions need script. The timetable has every train.");
    // The Key without script: the usual four.
    const lasts = await page.locator("[data-key] [data-key-system] h5").filter({ visible: true }).evaluateAll((hs) => hs.map((h) => h.parentElement!.lastElementChild!.textContent));
    expect(lasts).toEqual(["Live positions need script. The timetable has every train.", ...Array(3).fill("Live positions need script.")]);
    await ctx.close();
  });

  // The page's clock is held from before the page opens, and stepped by hand: the client gives up on a stream that hasn't
  // answered after 3 s (packages/data/src/live/browser.ts, `fallbackAfterMs`), and on a slow runner a clock left running
  // would take the cards past "connecting" before the test looked (#238). Held, nothing a timer or a frame schedules
  // runs unless the test steps it, so the island is brought up a frame at a time.
  async function connecting(page: Page, views: Record<string, unknown>) {
    let answer!: () => void;
    const answered = new Promise<void>((done) => (answer = done));
    await page.clock.install({ time: EVENING });
    await page.clock.pauseAt(EVENING.getTime() + 1_000);
    await routeLive(page, views);
    // The network stream answers only when the test says: until then it is connecting.
    await page.route(/\/sse\/network(\?|$)/, async (route) => {
      await answered;
      await route.fallback();
    });
    const asked = page.waitForRequest(/\/sse\/network(\?|$)/);
    await page.goto("/map/");
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    // Effects wait for a frame or a 100 ms timer: step 400 ms of the page's time, well short of the 3 s.
    for (let i = 0; i < 4; i++) await page.clock.runFor(100);
    // The client is a lazy chunk, and its 3 s start when it asks: the held clock doesn't hold the chunk.
    await asked;
    return answer;
  }

  test("with the stream connecting the cards say live data is on its way; answered without BART's row, BART has none", async ({ page }) => {
    const view = { ...NETWORK, systems: NETWORK.systems.filter((x) => x.system !== "bart"), vehicles: NETWORK.vehicles.filter((v) => v.system !== "bart") };
    const answer = await connecting(page, { network: view });
    for (const id of ["bart", "vta", "muni"]) await expect(head(page, id), id).toHaveText(said(id, "Getting live data…"));
    answer();
    // VTA's row came: the view arrived. BART's didn't: it has none.
    await expect.poll(async () => { await page.clock.runFor(50); return head(page, "vta").textContent(); }).toMatch(/positions from 511$/);
    await expect(head(page, "bart")).toHaveText(said("bart", "No live data right now"));
  });

  test("a stream that hasn't answered by the client's 3 s stops saying live data is on its way", { tag: "@core" }, async ({ page }) => {
    await connecting(page, { network: NETWORK });
    for (const id of ["bart", "vta", "muni"]) await expect(head(page, id), id).toHaveText(said(id, "Getting live data…"));
    // Just short of the client's fallback timer: still connecting.
    await page.clock.runFor(2_000);
    for (const id of ["bart", "vta", "muni"]) await expect(head(page, id), id).toHaveText(said(id, "Getting live data…"));
    await page.clock.runFor(1_500);
    for (const id of ["bart", "vta", "muni"]) await expect(head(page, id), id).not.toHaveText(said(id, "Getting live data…"));
  });

  // #240: a stream that hasn't answered in 3 s counts as answered by the client (browser.ts › the fallback timer); the
  // page's words don't: it has heard nothing of the feed.
  test("a stream that hasn't answered: the cards and the positions line say live data hasn't reached the page, never that there is none", async ({ page }) => {
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    // The network stream never answers.
    await page.route(/\/sse\/network(\?|$)/, () => {});
    await page.goto("/map/");
    for (const id of ["bart", "vta", "muni"]) await expect(head(page, id), id).toHaveText(said(id, "Live data hasn’t reached the page yet"), { timeout: 15_000 });
    await expect(page.locator("[data-trains]")).toContainText("Train positions are estimated from the published timetable; live positions from 511 haven't reached the page yet.");
    await expect(page.locator("#map-pane")).not.toContainText("No live data right now");
    await expect(page.locator("#map-pane")).not.toContainText("511 has none right now");
  });

  test("a timetable that can't load: the header, the trains and Caltrain's card say the timetable failed, never loading for ever", { tag: "@core" }, async ({ page }) => {
    await page.route("**/map/timetable.json", (route) => route.fulfill({ status: 500, body: "test: no timetable" }));
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/");
    await expect(page.locator("[data-trains]")).toContainText("The timetable couldn’t load here. Every train is on the Timetable page.");
    await expect(page.locator("[data-trains] a[href='/timetable']")).toBeVisible();
    await expect(head(page, "caltrain")).toHaveText(/, The timetable couldn’t load here$/);
    await expect(page.locator("#map-pane")).not.toContainText("Loading the timetable…");
    await expect(page.locator("#map-pane")).not.toContainText("Train positions couldn’t load");
    // The Area's lists too.
    await page.goto("/map/millbrae/");
    await expect(page.locator("[aria-labelledby=area-caltrain]")).toContainText("The timetable couldn’t load here. Every train is on the Timetable page.");
    await expect(page.locator("[aria-labelledby=area-near]")).toContainText("The timetable couldn’t load here. Every train is on the Timetable page.");
  });
});

// The system cards (WP23, boards 33, 51, 62, 66, 76): a click, Enter, Space or tap opens a card in the list and the
// cards below make room; the switch beside the head opens nothing. Since the owner's review of 2026-12-15 pointing at a
// head opens nothing either (the hover peek is gone), and an opened card holds only its lines' chips: Caltrain, with
// one line, has none, so its head is words and not a button. Opening flips aria-expanded once.
/** Each card's head: a button, or Caltrain's words. */
const heads = (page: Page) => page.locator("[data-system-card] [data-head]");
/** The line switches' chunk has come after hydration: BART's head is a button that opens to its chips. */
const chipsReady = (page: Page) => expect(page.locator("[data-system-card=bart] button[aria-expanded]")).toHaveCount(1);
const cardAt = (page: Page, i: number) => page.locator("[data-system-card]").nth(i);
/** Each head's top, to the pixel. */
const ys = (page: Page) => heads(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
/** The middle of each head on the page. */
const middles = (page: Page) => heads(page).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
/** How far the pane's own scroller (the one a rider's wheel moves) is scrolled. */
const paneScroll = (page: Page) => page.locator("[data-system-card]").first().evaluate((e) => {
  let p = e.parentElement!;
  while (!/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement!;
  return p.scrollTop;
});
/**
 * The cards scrolled to the top of the pane's view, so the pointer can reach all six. Only the pane scrolls, as under a
 * rider's wheel: scrollIntoView would also scroll the map's `overflow: hidden` shell, a place no rider can reach.
 */
async function toCards(page: Page) {
  await page.locator("[data-system-card]").first().evaluate((e) => {
    let p = e.parentElement!;
    while (!/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement!;
    p.scrollTop += e.getBoundingClientRect().top - p.getBoundingClientRect().top;
  });
  await scrollStill(page);
  await chipsReady(page);
}
/**
 * The pane's scroller has come to rest: the same scrollTop across two frames (a smooth scroll has landed, and the
 * frame's scroll events are out), so the pointer meets the heads where they now are.
 */
async function scrollStill(page: Page) {
  await expect.poll(() => page.locator("[data-system-card]").first().evaluate((e) => new Promise<boolean>((done) => {
    let p = e.parentElement!;
    while (!/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement!;
    const at = p.scrollTop;
    requestAnimationFrame(() => requestAnimationFrame(() => done(p.scrollTop === at)));
  }))).toBe(true);
}

test.describe("the cards, with motion", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });

  // The owner's review, 2026-12-15: no card on hover. A pointer resting on a head shows nothing new, at any width.
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`at ${size.width}, a pointer resting on each head opens nothing and moves nothing; a press opens one`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, "/map/", { network: NETWORK });
      if (size.width < 900) {
        await page.locator("button[data-systems-button]").click();
        await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      }
      await toCards(page);
      await expect(heads(page)).toHaveCount(6);
      // The sheet's rise to half has landed before anything is measured.
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      await scrollStill(page);
      const opened: string[] = [];
      await page.exposeFunction("__opened", (id: string) => opened.push(id));
      await page.evaluate(() => new MutationObserver((rs) => {
        for (const r of rs) {
          const el = r.target as HTMLElement;
          if (el.dataset.state !== "rest") (window as unknown as { __opened(id: string): void }).__opened(el.dataset.systemCard!);
        }
      }).observe(document.querySelector("[data-system-card]")!.parentElement!, { attributes: true, attributeFilter: ["data-state"], subtree: true }));
      const tops = await ys(page);
      const m = await middles(page);
      for (const [i, at] of m.entries()) {
        if (at.y < 0 || at.y > size.height) continue;
        await page.mouse.move(at.x, at.y, { steps: 3 });
        // Well past the 150 ms the old hover waited.
        await page.waitForTimeout(400);
        expect(await cardAt(page, i).locator("[data-chips]").count(), `card ${i + 1}'s chips, pointed at`).toBe(0);
      }
      expect(opened, "no card opened while pointed at").toEqual([]);
      expect(await ys(page), "nothing moved").toEqual(tops);
      if (size.width < 900) await expect(page.locator(shell), "the sheet stayed at half").toHaveAttribute("data-sheet", "half");
      await expect(page.locator("[data-system-card] [data-chips]")).toHaveCount(0);
      // A press opens it.
      await heads(page).nth(1).click();
      await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
      await expect(heads(page).nth(1)).toHaveAttribute("aria-expanded", "true");
    });
  }

  test("a click opens and the cards below make room; the switch opens nothing", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await toCards(page);
    const tops = await ys(page);
    const scrolled = await paneScroll(page);
    await heads(page).nth(1).click();
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    await expect(heads(page).nth(1)).toHaveAttribute("aria-expanded", "true");
    await page.mouse.move(700, 450);
    // The Carry has landed: the cards above stay, every card below has moved down by the chips' height.
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const opened = await ys(page);
    expect(opened.slice(0, 2)).toEqual(tops.slice(0, 2));
    for (let i = 2; i < 6; i++) expect(opened[i], `card ${i + 1}`).toBeGreaterThan(tops[i] + 40);
    // The switch beside a resting head: the system goes off; the card doesn't open, and nothing moves.
    const vtaSwitch = cardAt(page, 2).getByRole("switch");
    await vtaSwitch.hover();
    await page.waitForTimeout(300);
    await vtaSwitch.click();
    await expect(vtaSwitch).toHaveAttribute("aria-checked", "false");
    await page.waitForTimeout(300);
    await expect(cardAt(page, 2)).toHaveAttribute("data-state", "rest");
    await expect(heads(page).nth(2)).toHaveAttribute("aria-expanded", "false");
    expect(await ys(page)).toEqual(opened);
    // The open card's own switch leaves it open.
    await cardAt(page, 1).getByRole("switch").click();
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    // Both back on. BART's note went to one line and back, so the cards below Carry: let them land before the next
    // click. Clicking VTA's switch mid-glide makes Playwright retry it as "not stable", and its retries scrollIntoView
    // with block "end", "center" or "start", scrolling the pane (and the shell) under the test.
    await cardAt(page, 1).getByRole("switch").click();
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    expect(await ys(page), "the cards below BART are back where they were").toEqual(opened);
    await vtaSwitch.click();
    expect(await paneScroll(page), "nothing so far has scrolled the pane").toBe(scrolled);
    // A second click on the head closes it, and the cards close up again with the pane where it was.
    await heads(page).nth(1).click();
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "rest");
    await page.mouse.move(700, 450);
    await expect.poll(() => ys(page)).toEqual(tops);
    expect(await paneScroll(page)).toBe(scrolled);
  });

});

test.describe("the cards, on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("keyboard: Tab goes switch, next head, switch; Enter opens; the pane button folds it away and focus never lands inside", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await chipsReady(page);
    // Caltrain's head is words, not a stop for Tab: its switch is the first control in the cards.
    await page.locator("#bay-systems").focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("switch", { name: "Caltrain on the map" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(heads(page).nth(1)).toBeFocused();
    // Focus alone opens nothing.
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "rest");
    await page.keyboard.press("Enter");
    await expect(heads(page).nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    // Closed and open again from the keyboard.
    await page.keyboard.press("Space");
    await expect(heads(page).nth(1)).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(heads(page).nth(1)).toHaveAttribute("aria-expanded", "true");
    // The switch, from the keyboard: Space switches BART off and the card stays open.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("switch", { name: "BART on the map" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("switch", { name: "BART on the map" })).toHaveAttribute("aria-checked", "false");
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    // Back to the pane's button, which sits just before the pane, by Shift+Tab alone.
    const hide = page.getByRole("button", { name: "Hide panel" });
    for (let i = 0; i < 40 && !(await hide.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press("Shift+Tab");
    await expect(hide).toBeFocused();
    await page.keyboard.press("Enter");
    const show = page.getByRole("button", { name: /^Show panel/ });
    await expect(show).toBeFocused();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      expect(await inPane(page), `Tab ${i + 1}`).toBe(false);
      // On a control the rider can see, or off the end of the page (the browser's own), never in hidden content.
      expect(await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        return !a || a === document.body || (a.closest("[inert]") === null && a.checkVisibility({ visibilityProperty: true }));
      }), `Tab ${i + 1} lands on something seen`).toBe(true);
    }
    // And back with the keyboard: the pane returns and the card is still open.
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Hide panel" })).toHaveAttribute("aria-expanded", "true");
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
  });

  test("a card's state change is announced once", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ caltrain: true, bart: true, vta: false, muni: false, ferry: false, rail: false })), SYSTEMS_KEY);
    await open(page, "/map/", { network: NETWORK });
    await toCards(page);
    // Every change to an aria-expanded or aria-checked inside the cards, and every text a live region takes.
    await page.evaluate(() => {
      const log: string[] = [];
      (window as unknown as { __heard: string[] }).__heard = log;
      const cards = document.querySelector("[data-system-card]")!.parentElement!;
      new MutationObserver((rs) => {
        for (const r of rs) {
          const el = r.target as HTMLElement;
          const now = el.getAttribute(r.attributeName!);
          if (now !== r.oldValue) log.push(`${el.closest<HTMLElement>("[data-system-card]")!.dataset.systemCard} ${r.attributeName}=${now}`);
        }
      }).observe(cards, { attributes: true, attributeOldValue: true, attributeFilter: ["aria-expanded", "aria-checked"], subtree: true });
      for (const region of document.querySelectorAll("[role='status'], [aria-live]")) {
        let was = region.textContent;
        new MutationObserver(() => {
          if (region.textContent !== was) log.push(`said: ${(was = region.textContent)}`);
        }).observe(region, { childList: true, characterData: true, subtree: true });
      }
    });
    const heard = () => page.evaluate(() => (window as unknown as { __heard: string[] }).__heard);
    // Pointing says nothing: nothing opens, and the head's state doesn't change.
    await heads(page).nth(1).hover();
    await page.waitForTimeout(300);
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "rest");
    await page.mouse.move(700, 450);
    // Opening: aria-expanded flips once, and no live region speaks over it.
    await heads(page).nth(1).click();
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    await page.waitForTimeout(300);
    expect(await heard()).toEqual(["bart aria-expanded=true"]);
    // A switch: aria-checked flips once, and the status line says once that BART is alone.
    await page.getByRole("switch", { name: "Caltrain on the map" }).click();
    await expect(statusLine(page)).toHaveText(ALONE);
    await page.waitForTimeout(300);
    expect(await heard()).toEqual(["bart aria-expanded=true", "caltrain aria-checked=false", `said: ${ALONE}`]);
  });

  // The owner's review, 2026-12-15: one Key for every system, outside the cards, one group a screen reader hears named.
  test("the Key under the cards follows the switches, in the cards' order; no card holds a key", async ({ page }) => {
    await open(page, "/map/", { network: NETWORK });
    await chipsReady(page);
    const key = page.getByRole("group", { name: "Key", exact: true });
    await expect(key).toBeVisible();
    const names = key.locator("[data-key-system]:visible h5");
    await expect(names).toHaveText(["Caltrain", "BART", "VTA light rail", "Muni Metro"]);
    // Under the cards, and none of it inside one.
    const lastCard = await page.locator("[data-system-card='rail']").boundingBox();
    expect((await key.boundingBox())!.y).toBeGreaterThan(lastCard!.y + lastCard!.height);
    expect(await key.locator("[data-system-card]").count()).toBe(0);
    // Switches on and off: the Key follows, in the cards' order.
    await page.getByRole("switch", { name: "Ferries on the map" }).click();
    await expect(names).toHaveText(["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries"]);
    await page.getByRole("switch", { name: "BART on the map" }).click();
    await expect(names).toHaveText(["Caltrain", "VTA light rail", "Muni Metro", "Ferries"]);
    await expect(key.locator("[data-key-system='ferry']")).toContainText("Boats");
    // An opened card holds its chips and nothing of the key.
    for (const id of ["bart", "vta", "muni"]) await page.locator(`[data-system-card='${id}'] button[aria-expanded]`).click();
    await expect(page.locator("[data-system-card] [data-chips]")).toHaveCount(3);
    expect(await page.locator("[data-system-card] :is(h5, h6, ul, [role='region'])").count()).toBe(0);
    await expect(page.locator("[data-system-card='caltrain'] button")).toHaveCount(1);
    await expect(page.locator("[data-system-card='caltrain'] button")).toHaveAttribute("role", "switch");
    // Every system off: a sentence in place of the marks.
    for (const name of ["Caltrain on the map", "VTA light rail on the map", "Muni Metro on the map", "Ferries on the map"]) await page.getByRole("switch", { name }).click();
    await expect(names).toHaveCount(0);
    await expect(key).toContainText("No system is on the map, so there are no marks to explain.");
  });

});

// The kit Sheet opens a phone's half sheet fully when keyboard focus lands below its fold (d25cfa8). Beside the map
// there is no fold to open. The sheet is left at half on a phone and the window then widened, so the rule has the state
// it acts on; Tab then walks down the side pane to a link far below its fold, at the narrowest wide screen and a common
// one, and the pane stays as it was.
for (const width of [900, 1440]) {
  test.describe(`a wide screen, ${width}px`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Tab to a link below the side pane's fold changes nothing, though the sheet was left at half", async ({ page }) => {
      await open(page, "/map/");
      const shellEl = page.locator(shell);
      await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(shellEl).toHaveAttribute("data-sheet", "half");
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      await expect(shellEl).toHaveAttribute("data-sheet", "half");
      const pane = page.locator("#map-pane > section");
      const box = await pane.boundingBox();
      expect(box!.width, "the side pane").toBe(400);
      const gilroy = page.getByRole("navigation", { name: "Stations, San Francisco to Gilroy" }).getByRole("link", { name: /^Gilroy/ });
      // The precondition: Gilroy is below the pane's fold, out of sight until the pane scrolls.
      expect(await gilroy.evaluate((a) => a.getBoundingClientRect().top > innerHeight), "Gilroy starts below the fold").toBe(true);
      // Keyboard focus, by real Tab presses from the pane's button, which sits just before the pane.
      await page.getByRole("button", { name: "Hide panel" }).focus();
      for (let i = 0; i < 150 && !(await gilroy.evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press("Tab");
      await expect(gilroy).toBeFocused();
      expect(await gilroy.evaluate((a) => a.matches(":focus-visible")), "keyboard focus").toBe(true);
      await page.waitForTimeout(400);
      await expect(shellEl).toHaveAttribute("data-sheet", "half");
      await expect(pane).toBeInViewport({ ratio: 1 });
      expect(await pane.boundingBox()).toEqual(box);
      // Focus scrolled the pane to the link, inside the pane.
      await expect(gilroy).toBeInViewport();
    });
  });
}

// The site's service worker fetches a mode's chunk itself once it controls the page, past page.route: held here, it is held.
test.describe("a phone whose Area chunk is held", () => {
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

  // Decided by what main does: the heading belongs to the Area's chunk, so while that hasn't loaded there is nothing to
  // focus. The sheet still rises to half, focus stays on the button that was pressed, and nothing throws.
  test("with the Area not loaded yet the Systems button still raises the sheet, and focus stays on the button", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/\/_astro\/area\.[\w-]+\.js$/, () => {});
    await open(page, "/map/", { network: NETWORK });
    await page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Area", exact: true }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", /.+/);
    await expect(page.locator('section[class*="_sheet_"] [aria-busy="true"]')).toBeVisible();
    await expect(page.locator("#area-systems")).toHaveCount(0);
    const button = page.locator("button[data-systems-button]");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    await button.click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect(button).toBeFocused();
    expect(errors).toEqual([]);
  });
});

test.describe("the cards and the sheet, on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("phone: the Systems button opens the sheet to On the map and carries the count", { tag: "@core" }, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ caltrain: true, bart: true, vta: true, muni: true, ferry: true, rail: false })), SYSTEMS_KEY);
    await open(page, "/map/", { network: NETWORK });
    const button = page.locator("button[data-systems-button]");
    await expect(button).toHaveAccessibleName("Systems, 5 of 6 on the map");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    await button.click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    const heading = page.locator("#bay-systems");
    await expect(heading).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    await expect(heading).toBeInViewport({ ratio: 1 });
    // The cards under it are in view too, and a tap on BART's head opens it, as a click does (Caltrain's, one line, has
    // nothing to open).
    await chipsReady(page);
    await heads(page).nth(1).tap();
    await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
    await ctx.close();
  });

  // On a station's Area the button goes to the Area's own switches (BayMap.tsx › toSystems), which the Bay's pane doesn't have.
  test("phone: on a station's Area the Systems button raises the sheet to half and puts focus on the Area's systems heading", async ({ page }) => {
    await open(page, "/map/millbrae/", { network: NETWORK });
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    await page.locator("button[data-systems-button]").click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    const heading = page.locator("#area-systems");
    await expect(heading).toBeFocused();
    await expect(page.locator("#bay-systems")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    await expect(heading).toBeInViewport({ ratio: 1 });
  });

  // The browser scrolls the focused element into the sheet's body before the focus event, so the kit's Sheet judges
  // the fold in the body's content, not on screen.
  test("at half, Tab moving focus below the fold opens the sheet fully", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/");
    await page.getByRole("button", { name: "Show more of the sheet" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    // On the map comes first in the Bay pane now (board 27); the Lines link, under it and Caltrain's trains, is below
    // the half sheet's fold: Tab walks down to it from the handle, past the cards and the trains.
    const lines = page.locator("[data-lines-link]");
    await expect(lines).toHaveAccessibleName("Every line, stop by stop");
    const below = await lines.evaluate((a) => a.getBoundingClientRect().top > innerHeight);
    expect(below, "the Lines link starts below the fold").toBe(true);
    for (let i = 0; i < 80 && !(await lines.evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(lines).toBeFocused();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full", { timeout: 1_000 });
  });

  // At peek the body has no height under the glance (#241): Tab from the glance would walk every link in it unseen. The
  // kit's Sheet opens to half when keyboard focus enters the body; a click on the glance opens it too, by its own rule.
  test("at peek, Tab from the glance into the body opens the sheet to half, with what has focus in view", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/");
    const glance = page.locator("[data-sheet-glance]");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    await glance.focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    const inSheet = () => page.evaluate(() => {
      const el = document.activeElement!, r = el.getBoundingClientRect();
      return { inBody: Boolean(el.closest('section[class*="_sheet_"] [class*="_body_"]')), visible: r.bottom > 0 && r.top < innerHeight && r.height > 0 };
    });
    expect(await inSheet()).toEqual({ inBody: true, visible: true });
    // On to the first link: in view at half, and the sheet stays there.
    for (let i = 0; i < 5 && !(await page.evaluate(() => document.activeElement?.matches("a[href], button") ?? false)); i++) await page.keyboard.press("Tab");
    expect(await inSheet()).toEqual({ inBody: true, visible: true });
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
  });

  test("at peek, a pointer's focus on a link in the body leaves the sheet at peek", async ({ page }) => {
    await open(page, "/map/");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    // A pointer's focus on a link in the body: the body has no height at peek, so after a real click elsewhere (the
    // modality is the mouse's) the link is focused and clicked from the script. The click is kept from moving the map.
    // On the header's pill, left of the live label, whose 44px target covers the title.
    const pill = (await page.locator('[class*="_topbar_"] > [class*="_title_"]').boundingBox())!;
    await page.mouse.click(pill.x + 2, pill.y + pill.height / 2);
    await page.evaluate(() => addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }));
    // The first link in the body that is rendered (the no-script keys are hidden).
    await page.evaluate(() => {
      const links = document.querySelectorAll<HTMLElement>('section[class*="_sheet_"] [class*="_body_"] a[href]');
      [...links].find((a) => a.getClientRects().length && getComputedStyle(a).visibility !== "hidden")!.dataset.peekLink = "";
    });
    const link = page.locator("[data-peek-link]");
    await link.evaluate((a: HTMLElement) => { a.focus(); a.click(); });
    await expect(link).toBeFocused();
    expect(await link.evaluate((a) => a.matches(":focus-visible")), "not the keyboard's focus").toBe(false);
    await page.waitForTimeout(300);
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
  });

  // The move to full is the kit Sheet's Doors, as peek to half is (#239): a height, ending 72px below the top.
  for (const motion of ["no-preference", "reduce"] as const) {
    test(`half to full ${motion === "reduce" ? "jumps, under reduced motion" : "moves its height with Doors"}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, "/map/");
      await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      const sheet = page.locator('section[class*="_sheet_"]');
      await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
      // Doors lasts 220ms, less than a busy machine can take between the click and the next look, so the sheet writes down
      // what moved: a transition already over by then still counts.
      await sheet.evaluate((el: HTMLElement) => {
        el.dataset.moved = "";
        el.addEventListener("transitionrun", (e) => { if (e.target === el) el.dataset.moved += `${e.propertyName} `; });
      });
      await page.getByRole("button", { name: "Show the whole sheet" }).click();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full");
      if (motion !== "reduce") await expect(sheet).toHaveAttribute("data-moved", /\bheight\b/);
      await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
      if (motion === "reduce") await expect(sheet).not.toHaveAttribute("data-moved", /\bheight\b/);
      const box = (await sheet.boundingBox())!;
      expect(Math.round(box.y)).toBe(72);
      expect(Math.round(box.y + box.height)).toBe(844);
    });
  }

  // Stop following with the sheet at half (BayMap.tsx › onPick): focus goes to the train's row, or to the heading its card's
  // place goes to. Where the sheet ends up is the kit Sheet's rule, which main applies as it does today and these pin: the
  // keyboard moving focus to something that was below the fold when it moved opens the sheet fully, and a tap or click
  // doesn't. The row is below the fold for that moment, since the picked card is still above it.
  test.describe("Stop following, with the sheet at half", () => {
    const row = (page: Page) => page.locator("[data-trains] button[data-train-row='614']");
    const toHalf = async (page: Page, path: string) => {
      await open(page, path, { network: NETWORK });
      await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    };
    const touch = async (browser: Browser) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", serviceWorkers: "block" });
      return { ctx, page: await ctx.newPage() };
    };

    test("by tap, a Caltrain train's row takes focus and the sheet stays at half", { tag: "@core" }, async ({ browser }) => {
      const { ctx, page } = await touch(browser);
      await toHalf(page, "/map/?train=614");
      await page.getByRole("button", { name: "Stop following train 614" }).tap();
      await expect(page.locator('[aria-label="The train you picked"]')).toHaveCount(0);
      await expect(row(page)).toBeFocused();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      await expect(row(page)).toBeInViewport({ ratio: 1 });
      await ctx.close();
    });

    test("by tap, a train with no row sends focus to Caltrain trains now, and the sheet stays at half", async ({ browser }) => {
      const { ctx, page } = await touch(browser);
      await toHalf(page, "/map/?train=bart%3A1973133");
      await page.getByRole("button", { name: "Stop following this train" }).tap();
      await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeFocused();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeInViewport({ ratio: 1 });
      await ctx.close();
    });

    test("by keyboard, the row takes focus and the sheet opens fully, where the row is in view", { tag: "@core" }, async ({ page }) => {
      await toHalf(page, "/map/?train=614");
      await page.getByRole("button", { name: "Stop following train 614" }).focus();
      await page.keyboard.press("Enter");
      await expect(row(page)).toBeFocused();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full");
      await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
      await expect(row(page)).toBeInViewport({ ratio: 1 });
    });
  });

  // The fold is the body's own height, a whole number of pixels, and a layout's boxes end on fractions of one (a 20.8px
  // line): an element that ends flush with the fold, or a sliver of a pixel past it, has nothing below the fold that a rider
  // could see. Built in the page, since no natural layout is flush on demand: a spacer before one of the first links
  // puts its bottom at the fold plus `over`, then the keyboard focuses it.
  for (const [over, opens] of [[0, false], [0.4, false], [3, true]] as const) {
    test(`at half, keyboard focus on an element ending ${over ? `${over}px past` : "flush with"} the fold ${opens ? "opens" : "leaves"} the sheet ${opens ? "fully" : "at half"}`, async ({ page }) => {
      await open(page, "/map/");
      await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
      const end = await page.evaluate((over) => {
        const body = document.querySelector('section[class*="_sheet_"] [class*="_body_"]') as HTMLElement;
        const bottom = (e: HTMLElement) => e.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop;
        const fold = body.clientHeight;
        const links = [...body.querySelectorAll<HTMLElement>("a[href], button")].filter((e) => e.getBoundingClientRect().height > 0 && bottom(e) > 20 && bottom(e) < fold - 10);
        const target = links.at(-1)!;
        const spacer = document.createElement("div");
        target.before(spacer);
        // Each pass takes up what the last left over (boxes are laid out to 1/64px).
        let h = 0;
        for (let i = 0; i < 4; i++) spacer.style.height = `${(h += fold + over - bottom(target))}px`;
        target.dataset.fold = "";
        return { fold, bottom: bottom(target) };
      }, over);
      expect(end.bottom - end.fold, "the element ends where the test says").toBeCloseTo(over, 1);
      // Keyboard modality, then focus without a scroll: the browser's own scroll-into-view is not what is under test.
      await page.keyboard.press("Tab");
      await page.evaluate(() => (document.querySelector("[data-fold]") as HTMLElement).focus({ preventScroll: true }));
      await expect(page.locator("[data-fold]")).toBeFocused();
      expect(await page.locator("[data-fold]").evaluate((e) => e.matches(":focus-visible")), "keyboard focus").toBe(true);
      if (opens) await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full", { timeout: 1_000 });
      else {
        await page.waitForTimeout(400);
        await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
      }
    });
  }

  test("at half, a mouse click on a link the rider scrolled to below the fold leaves the sheet at half", async ({ page }) => {
    await open(page, "/map/");
    await page.getByRole("button", { name: "Show more of the sheet" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    const gilroy = page.getByRole("navigation", { name: "Stations, San Francisco to Gilroy" }).getByRole("link", { name: /^Gilroy/ });
    expect(await gilroy.evaluate((a) => a.getBoundingClientRect().top > innerHeight), "Gilroy starts below the fold").toBe(true);
    // The wheel scrolls the half sheet's body until Gilroy is in view.
    const sheet = (await page.locator('section[class*="_sheet_"]').boundingBox())!;
    await page.mouse.move(sheet.x + sheet.width / 2, sheet.y + sheet.height * 0.75);
    for (let i = 0; i < 40 && !(await gilroy.evaluate((a) => a.getBoundingClientRect().bottom < innerHeight)); i++) await page.mouse.wheel(0, 300);
    await expect(gilroy).toBeInViewport({ ratio: 1 });
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    // Only the focus is under test: the click itself is kept from moving the map.
    await page.evaluate(() => addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }));
    await gilroy.click();
    await expect(gilroy).toBeFocused();
    await page.waitForTimeout(200);
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
  });

  test("Area and Station dim when no Caltrain station is on screen", async ({ page }) => {
    await open(page, "/map/");
    const views = page.getByRole("navigation", { name: "Map views" });
    await page.evaluate(() => (window as unknown as { __caltripMap: { jumpTo(o: object): void } }).__caltripMap.jumpTo({ center: [-122.27205, 37.80295], zoom: 12 }));
    for (const name of ["Area", "Station"]) {
      await expect(views.getByRole("link", { name, exact: true })).toHaveAttribute("aria-disabled", "true");
      await expect(views.getByRole("link", { name, exact: true })).toHaveAccessibleDescription("No Caltrain station near the middle of the map.");
    }
    await expect(views.getByRole("link", { name: "Bay", exact: true })).not.toHaveAttribute("aria-disabled");
  });

  // A train picked is what Area and Station are about: with the 654 picked at San Francisco, Area went to San Carlos.
  test("with a train picked, Area and Station go to its next station, wherever the map is", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/?train=614", { network: NETWORK });
    const v = NETWORK.vehicles.find((x) => x.id === "614")!, id = (v.standing ?? v.next?.station)!;
    const views = page.getByRole("navigation", { name: "Map views" });
    // Over Oakland, with no Caltrain station on screen: the picked train still gives both somewhere to go.
    await page.evaluate(() => (window as unknown as { __caltripMap: { jumpTo(o: object): void } }).__caltripMap.jumpTo({ center: [-122.27205, 37.80295], zoom: 12 }));
    const area = views.getByRole("link", { name: "Area", exact: true });
    await expect(area).not.toHaveAttribute("aria-disabled");
    await expect(area).toHaveAttribute("href", `/map/${id}/`);
    await expect(views.getByRole("link", { name: "Station", exact: true })).toHaveAttribute("href", `/map/${id}/platforms/`);
    await area.click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", id);
    await expect(page).toHaveURL(/[?&]train=614/);
  });

  test("a system switched on out of view: its card passes axe", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await open(page, "/map/gilroy/"); await nudge(page);
      await page.locator("button[data-systems-button]").click();
      await sw(page, "Ferries").click();
      await expect(page.getByText("Off screen")).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      await page.evaluate((k) => localStorage.removeItem(k), SYSTEMS_KEY);
    }
  });
});

// axe (WCAG 2.2 A and AA) at both sizes in both themes, with a card open, with the pane put away (wide only; the phone
// has no pane to put away) and with a train picked; with Archivo loaded.
const AXE_SIZES = [{ name: "desk", width: 1440, height: 900 }, { name: "phone", width: 390, height: 844 }] as const;
for (const vp of AXE_SIZES) for (const theme of ["light", "dark"] as const) for (const state of ["card open", "pane away", "train picked"] as const) {
  if (state === "pane away" && vp.name === "phone") continue;
  test.describe(`axe ${vp.name} ${theme}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme });

    test(`axe ${vp.name} ${theme}: ${state}`, async ({ page }) => {
      await open(page, state === "train picked" ? "/map/?train=614" : "/map/", { network: NETWORK });
      if (state === "card open") {
        if (vp.name === "phone") await page.locator("button[data-systems-button]").click();
        await heads(page).nth(1).click();
        await expect(cardAt(page, 1)).toHaveAttribute("data-state", "open");
      } else if (state === "pane away") {
        await page.getByRole("button", { name: "Hide panel" }).click();
        await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
      } else {
        await expect(page.locator("[data-badge]")).toBeVisible();
      }
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  });
}

// Escape closes the topmost thing open, one a press, and gives focus back (baymap/escape.ts).
test.describe("Escape on the map", () => {
  const picked = '[aria-label="The train you picked"]';

  test("wide: the card beside a train, then the picked train", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "/map/?train=614", { network: NETWORK });
    await expect(page.locator(picked)).toBeVisible();
    const row = page.locator('button[data-train-row="614"]');
    await row.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator("[data-train-card][data-open]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-train-card][data-open]")).toHaveCount(0);
    await expect(page.locator(picked)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(picked)).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]train=/);
    await expect(row).toBeFocused();
  });

  test("phone: the sheet the Systems button raised, then the picked train; focus goes back to the button", { tag: "@core" }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/map/?train=614", { network: NETWORK });
    const button = page.locator("button[data-systems-button]");
    await button.click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect(page.locator("#bay-systems")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "peek");
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/[?&]train=614/);
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/[?&]train=/);
  });
});
