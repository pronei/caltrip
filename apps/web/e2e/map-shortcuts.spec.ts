// The shortcuts (WP23): Area and Station go to the Caltrain station nearest the middle of the map, so with none on
// screen they are dimmed, say why and do nothing; Bay and Lines (WP30) always go. And an upright phone opens the Bay turned 30°, its
// first paint already where the map lands. Each test reads the map root's data-* or window.__caltripMap, which a
// PUBLIC_E2E=1 build sets.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

type LngLat = [number, number];
type MapApi = { getCenter(): { lng: number; lat: number }; getZoom(): number; jumpTo(o: object): void; project(p: LngLat): { x: number; y: number } };
const corridor = JSON.parse(readFileSync(new URL("../src/map/data/corridor.json", import.meta.url), "utf8")) as { stations: { id: string; at: LngLat }[] };
const shell = '[class*="_shell_"]';
const OAKLAND: LngLat = [-122.27205, 37.80295];
const WHY = "No Caltrain station near the middle of the map.";

async function open(page: Page, path = "/map/") {
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  await page.goto(path);
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
}
const link = (page: Page, name: "Bay" | "Lines" | "Area" | "Station") => page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name, exact: true });
const camera = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { __caltripMap: MapApi }).__caltripMap;
  const c = m.getCenter();
  return { center: [c.lng, c.lat] as LngLat, zoom: m.getZoom() };
});
/** The reason's box: 1px while it is only the links' description, its text's size while it shows. */
const hint = (page: Page) => page.locator("#map-no-station");
const shown = async (page: Page) => ((await hint(page).boundingBox())?.width ?? 0) > 100;
const jump = (page: Page, to: { center: LngLat; zoom: number }) =>
  page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo(c), to);

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("with no Caltrain station on screen, Area and Station are dimmed, say why and go nowhere", { tag: "@core" }, async ({ page }) => {
    await open(page);
    for (const name of ["Bay", "Lines", "Area", "Station"] as const) await expect(link(page, name)).not.toHaveAttribute("aria-disabled");
    const bay = await camera(page);

    // Over Oakland, closer in: BART, and no Caltrain station inside the map.
    await jump(page, { center: OAKLAND, zoom: 12 });
    for (const name of ["Area", "Station"] as const) {
      await expect(link(page, name)).toHaveAttribute("aria-disabled", "true");
      await expect(link(page, name)).toHaveAccessibleDescription(WHY);
    }
    // Bay and Lines always go: neither needs a station.
    for (const name of ["Bay", "Lines"] as const) await expect(link(page, name)).not.toHaveAttribute("aria-disabled");

    // Enter on the dimmed Area: its click goes nowhere (the kit's guard prevents it), so the address and the camera stay.
    const before = await camera(page);
    type Clicked = { __clicked?: boolean };
    await page.evaluate(() => document.addEventListener("click", (e) => ((window as unknown as Clicked).__clicked = e.defaultPrevented), { once: true }));
    await link(page, "Area").focus();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => (window as unknown as Clicked).__clicked), "the click happened and was prevented").toBe(true);
    await page.waitForFunction(() => !(window as unknown as { __caltripMap: { isMoving(): boolean } }).__caltripMap.isMoving());
    await expect(page).toHaveURL(/\/map\/$/);
    const after = await camera(page);
    expect(after.center[0]).toBeCloseTo(before.center[0], 9);
    expect(after.center[1]).toBeCloseTo(before.center[1], 9);
    expect(after.zoom).toBeCloseTo(before.zoom, 9);
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "");

    // Hovering the dimmed Station shows the reason too.
    await page.locator("body").focus();
    await link(page, "Station").hover();
    await expect.poll(() => shown(page)).toBe(true);
    await page.mouse.move(700, 300);

    // Back over the Bay: both go again.
    await jump(page, bay);
    for (const name of ["Area", "Station"] as const) {
      await expect(link(page, name)).not.toHaveAttribute("aria-disabled");
      await expect(link(page, name)).not.toHaveAttribute("aria-describedby");
    }
  });
});

/** The shortcuts' box and each link's, and which link a point on the track's top and bottom edge lands on. */
const shortcutBoxes = (page: Page) => page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Map views"]')!;
  const box = nav.parentElement!.getBoundingClientRect();
  const track = nav.getBoundingClientRect();
  const links = [...nav.querySelectorAll("a")].map((a) => {
    const r = a.getBoundingClientRect(), x = r.left + r.width / 2;
    // The kit's hit area runs the track's full height (its ::before): the track's top and bottom rows reach the link.
    const hits = [track.top + 0.5, track.bottom - 0.5].every((y) => a.contains(document.elementFromPoint(x, y)));
    return { width: r.width, hits };
  });
  return { box: { x: box.x, y: box.y, width: box.width, height: box.height, centre: box.x + box.width / 2 }, track: { width: track.width, height: track.height }, links };
});

test.describe("the shortcuts are 320 × 44 (four of 80, with Lines since WP30), centred on the visible map", () => {
  for (const vp of [{ width: 1440, height: 900, centre: 520 }, { width: 390, height: 844, centre: 195 }]) {
    test(`at ${vp.width}×${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page);
      const { box, track, links } = await shortcutBoxes(page);
      expect(box.width).toBeCloseTo(320, 0);
      expect(box.height).toBeCloseTo(44, 0);
      expect(track.width).toBeCloseTo(320, 0);
      expect(track.height).toBeCloseTo(44, 0);
      expect(box.centre).toBeCloseTo(vp.centre, 0);
      expect(links).toHaveLength(4);
      // Lines first, then Bay beside Area, which zooming in on Bay leads to (the owner's review, 2026-12-15); `/map/`
      // is still the Bay, marked as the one shown.
      const named = page.getByRole("navigation", { name: "Map views" }).getByRole("link");
      await expect(named).toHaveText(["Lines", "Bay", "Area", "Station"]);
      await expect(link(page, "Bay")).toHaveAttribute("aria-current", "page");
      await expect(link(page, "Bay")).toHaveAttribute("href", "/map/");
      // Each link is a quarter of the track inside the kit's 3px padding ((320 − 6) / 4 = 78.5), and its target is 44 tall.
      for (const l of links) {
        expect(l.width).toBeGreaterThanOrEqual(78.5);
        expect(l.hits).toBe(true);
      }
      if (vp.width === 1440) {
        // With the pane put away, they centre on the whole width.
        await page.getByRole("button", { name: "Hide panel" }).click();
        await expect.poll(async () => Math.round((await shortcutBoxes(page)).box.centre)).toBe(720);
      }
    });
  }
});

for (const theme of ["light", "dark"] as const) {
  test.describe(`the reason, shown (${theme})`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: theme });

    test("shows above the shortcuts while a dimmed one has keyboard focus, not a live one, and passes axe", async ({ page }) => {
      await open(page);
      await jump(page, { center: OAKLAND, zoom: 12 });
      await expect(link(page, "Area")).toHaveAttribute("aria-disabled", "true");
      // Only the links' description until one of them has focus.
      await expect(hint(page)).toHaveCount(1);
      expect(await shown(page)).toBe(false);
      await link(page, "Lines").focus();
      expect(await shown(page)).toBe(false);
      // Bay comes next, beside Area (the owner's review, 2026-12-15): a live one, so the reason stays hidden.
      await page.keyboard.press("Tab");
      await expect(link(page, "Bay")).toBeFocused();
      await expect(link(page, "Bay")).not.toHaveAttribute("aria-disabled");
      expect(await shown(page)).toBe(false);
      await page.keyboard.press("Tab");
      await expect(link(page, "Area")).toBeFocused();
      await expect.poll(() => shown(page)).toBe(true);
      // Above the shortcuts, inside the window.
      const box = (await hint(page).boundingBox())!, nav = (await page.getByRole("navigation", { name: "Map views" }).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
      expect(box.x).toBeGreaterThanOrEqual(0);
      await expect(hint(page)).toHaveText("No Caltrain station near the middle of the map.");
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      // Back to a live shortcut: hidden again.
      await page.keyboard.press("Shift+Tab");
      await expect(link(page, "Bay")).toBeFocused();
      await expect.poll(() => shown(page)).toBe(false);
    });
  });
}

// The reason shows on :focus-visible, not :focus (#239): a mouse click leaves the dimmed link focused, and the reason
// used to stay up until focus moved, over the attribution on a phone.
test.describe("the reason, after a mouse click", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("goes when the pointer leaves the dimmed shortcut it clicked, and shows for the keyboard", async ({ page }) => {
    await open(page);
    await jump(page, { center: OAKLAND, zoom: 12 });
    await expect(link(page, "Area")).toHaveAttribute("aria-disabled", "true");
    // aria-disabled reads as not enabled to Playwright: the click is forced (a real mouse press all the same).
    await link(page, "Area").click({ force: true });
    await expect(link(page, "Area")).toBeFocused();
    expect(await link(page, "Area").evaluate((a) => a.matches(":focus-visible")), "a mouse's focus").toBe(false);
    // Pressed and hovered, it shows; the pointer gone, it goes, though the link keeps focus.
    await expect.poll(() => shown(page)).toBe(true);
    await page.mouse.move(700, 200);
    await expect.poll(() => shown(page)).toBe(false);
    await expect(link(page, "Area")).toBeFocused();
    // The keyboard reaching it: shown.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(link(page, "Area")).toBeFocused();
    await expect.poll(() => shown(page)).toBe(true);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // Since WP30 the control is 320 wide and the reason, on one line, is narrower than it: what matters is that it isn't
  // squeezed (one line, nothing clipped), sits centred over the shortcuts and stays inside the screen's margins.
  test("the reason above the dimmed shortcuts is one unclipped line, centred on them and inside the screen's margins", async ({ page }) => {
    await open(page);
    await jump(page, { center: OAKLAND, zoom: 12 });
    await expect(link(page, "Area")).toHaveAttribute("aria-disabled", "true");
    await link(page, "Area").focus();
    await expect.poll(() => shown(page)).toBe(true);
    const box = (await hint(page).boundingBox())!, nav = (await page.getByRole("navigation", { name: "Map views" }).boundingBox())!;
    expect(await hint(page).evaluate((h) => h.scrollWidth <= h.clientWidth), "the reason isn't clipped").toBe(true);
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(390 - 12);
    expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
    // Centred on the shortcuts, on one line.
    expect(Math.abs(box.x + box.width / 2 - (nav.x + nav.width / 2))).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThan(40);
  });

  test("the Bay opens turned 30°, and the first paint's stations sit where the map draws them", async ({ page }) => {
    await open(page);
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "-30");
    const stations = corridor.stations.filter((s) => ["san-francisco", "millbrae", "palo-alto", "san-jose-diridon"].includes(s.id));
    const drawn = await page.evaluate((stations) => {
      const m = (window as unknown as { __caltripMap: MapApi }).__caltripMap;
      return stations.map(({ id, at }) => {
        // The preview stays in the page under the map, faded out.
        const r = document.querySelector(`svg[class*="_previewPortrait_"] [data-station="${id}"]`)!.getBoundingClientRect();
        return { id, preview: { x: r.x + r.width / 2, y: r.y + r.height / 2 }, map: m.project(at) };
      });
    }, stations);
    expect(drawn).toHaveLength(4);
    for (const d of drawn) {
      expect(Math.abs(d.preview.x - d.map.x), d.id).toBeLessThan(2);
      expect(Math.abs(d.preview.y - d.map.y), d.id).toBeLessThan(2);
    }
  });
});
