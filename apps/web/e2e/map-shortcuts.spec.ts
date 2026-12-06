// The shortcuts (WP23): Area and Station go to the Caltrain station nearest the middle of the map, so with none on
// screen they are dimmed, say why and do nothing; Bay always goes. And an upright phone opens the Bay turned 30°, its
// first paint already where the map lands. Each test reads the map root's data-* or window.__caltripMap, which a
// PUBLIC_E2E=1 build sets.
import { readFileSync } from "node:fs";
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
const link = (page: Page, name: "Bay" | "Area" | "Station") => page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name, exact: true });
const camera = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { __caltripMap: MapApi }).__caltripMap;
  const c = m.getCenter();
  return { center: [c.lng, c.lat] as LngLat, zoom: m.getZoom() };
});
const jump = (page: Page, to: { center: LngLat; zoom: number }) =>
  page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo(c), to);

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("with no Caltrain station on screen, Area and Station are dimmed, say why and go nowhere", async ({ page }) => {
    await open(page);
    for (const name of ["Bay", "Area", "Station"] as const) await expect(link(page, name)).not.toHaveAttribute("aria-disabled");
    const bay = await camera(page);

    // Over Oakland, closer in: BART, and no Caltrain station inside the map.
    await jump(page, { center: OAKLAND, zoom: 12 });
    for (const name of ["Area", "Station"] as const) {
      await expect(link(page, name)).toHaveAttribute("aria-disabled", "true");
      await expect(link(page, name)).toHaveAccessibleDescription(WHY);
    }
    await expect(link(page, "Bay")).not.toHaveAttribute("aria-disabled");

    // Enter on the dimmed Area: the address and the camera stay.
    const before = await camera(page);
    await link(page, "Area").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/\/map\/$/);
    const after = await camera(page);
    expect(after.center[0]).toBeCloseTo(before.center[0], 9);
    expect(after.center[1]).toBeCloseTo(before.center[1], 9);
    expect(after.zoom).toBeCloseTo(before.zoom, 9);
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "");

    // Back over the Bay: both go again.
    await jump(page, bay);
    for (const name of ["Area", "Station"] as const) {
      await expect(link(page, name)).not.toHaveAttribute("aria-disabled");
      await expect(link(page, name)).not.toHaveAttribute("aria-describedby");
    }
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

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
