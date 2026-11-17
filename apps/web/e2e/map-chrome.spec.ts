// The live map's chrome (#83, #89): at 1440×900 and 390×844, on every tier and at every sheet height the map has,
// nothing covers a map control (no "intercepts pointer events") and no two controls' boxes overlap, the sheet
// included. The site header isn't drawn on map pages.
import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;
const TIERS = [
  { tier: "line", path: "/map/" },
  { tier: "area", path: "/map/palo-alto/" },
  { tier: "station", path: "/map/palo-alto/platforms/" },
] as const;

/** Each control by what it is; CSS module classes keep their local name (`_compass_1a2b3_9`). */
const CONTROLS: Record<string, string> = {
  back: 'a[aria-label="Caltrip home"]',
  title: '[class*="_topbar_"] > [class*="_title_"]',
  compass: 'button[aria-label^="North"]',
  zoom: 'nav[aria-label="Map zoom"]',
  scale: '[class*="_scale_"]',
  attribution: '[class*="_attribution_"]',
  note: '[class*="_basemapNote_"]',
  sheet: 'section[class*="_sheet_"]',
};
/** What a rider clicks: every one must receive the click itself. */
const CLICKABLE = ['a[aria-label="Caltrip home"]', 'button[aria-label^="North"]', 'nav[aria-label="Map zoom"] a', '[class*="_attribution_"] a', 'section[class*="_sheet_"] > button'];

async function open(page: Page, path: string, tier: string) {
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  // The tiles tiers: wait for MapLibre, which brings the Compass and the ScaleBar.
  if (tier !== "station") await page.waitForSelector('[class*="_mapReady_"]', { timeout: 30_000 });
  if (tier === "line") await page.waitForSelector(CONTROLS.compass);
  if (tier !== "station") await page.waitForSelector(CONTROLS.scale);
}

/** The visible controls' boxes, and every pair that overlaps by more than half a pixel each way. */
async function overlaps(page: Page) {
  return page.evaluate((controls) => {
    const boxes = Object.entries(controls).flatMap(([name, sel]) => {
      const el = document.querySelector(sel);
      if (!el) return [];
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (style.visibility === "hidden" || style.display === "none" || r.width === 0 || r.height === 0) return [];
      return [{ name, r: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }];
    });
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r, b = boxes[j].r;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 0.5 && y > 0.5) out.push(`${boxes[i].name} × ${boxes[j].name}`);
    }
    return { seen: boxes.map((b) => b.name), out };
  }, CONTROLS);
}

async function clickable(page: Page) {
  for (const sel of CLICKABLE) {
    const all = page.locator(sel);
    for (let i = 0; i < (await all.count()); i++) {
      const el = all.nth(i);
      if (!(await el.isVisible())) continue;
      // A trial click runs every actionability check, including "receives pointer events", without clicking.
      await el.click({ trial: true, timeout: 3_000 });
    }
  }
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    for (const { tier, path } of TIERS) {
      // Phones have a peek and a half-height sheet (the map's sheet has no full height); wide screens a side panel.
      for (const sheet of vp.name === "phone" ? (["peek", "half"] as const) : (["side"] as const)) {
        test(`${tier} tier, sheet ${sheet}: controls clear of each other and clickable`, async ({ page }) => {
          await open(page, path, tier);
          if (sheet === "half") {
            await page.getByRole("button", { name: "Show more of the sheet" }).click();
            await expect(page.locator("[data-sheet='half']")).toBeVisible();
          }
          await expect(page.locator(".site-header")).toBeHidden();
          await expect(page.locator(".site-footer")).toBeHidden();
          // Nothing from the rest of the page paints over the map: every point on a grid is the map's own.
          const strays = await page.evaluate(() => {
            const shell = document.querySelector('[class*="_shell_"]');
            const out: string[] = [];
            for (let x = 8; x < innerWidth; x += 48) for (let y = 8; y < innerHeight; y += 48) {
              const top = document.elementFromPoint(x, y);
              if (top && !shell?.contains(top)) out.push(`${x},${y}: ${top.tagName}.${top.getAttribute("class")}`);
            }
            return out;
          });
          expect(strays, "page parts over the map").toEqual([]);
          const { seen, out } = await overlaps(page);
          expect(seen).toEqual(expect.arrayContaining(["back", "zoom", "sheet"]));
          expect(out, `overlapping controls (${seen.join(", ")})`).toEqual([]);
          await clickable(page);
        });
      }
    }
  });
}
