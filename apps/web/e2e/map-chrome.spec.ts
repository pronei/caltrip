// The live map's chrome (#83, #89, WP17, with 200 marks from WP18): at 1440×900 and 390×844, on /map, an Area and a Station, at every sheet
// height the map has, and after turning the map, zooming in until it snaps, switching BART off, picking a train and (on
// a wide screen) putting the pane away, nothing covers a map control (no "intercepts pointer events") and no two
// controls' boxes overlap, the sheet included.
// The site header isn't drawn on map pages. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { expect, test, type Page } from "@playwright/test";
import { withMarks } from "./fixtures/marks";
import { EVENING, routeLive } from "./live";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;
const PAGES = [
  { kind: "bay", path: "/map/" },
  { kind: "area", path: "/map/palo-alto/" },
  { kind: "station", path: "/map/palo-alto/platforms/" },
] as const;

/** Each control by what it is; CSS module classes keep their local name (`_scale_1a2b3_9`). */
const CONTROLS: Record<string, string> = {
  back: 'a[aria-label="Caltrip home"]',
  title: '[class*="_topbar_"] > [class*="_title_"]',
  compass: 'button[aria-label^="North,"]',
  locate: 'button[aria-label="Show where I am"]',
  zoom: 'nav[aria-label="Map zoom"]',
  zoomIn: 'button[aria-label="Zoom in"]',
  zoomOut: 'button[aria-label="Zoom out"]',
  scale: '[class*="_scale_"]',
  attribution: '[class*="_attribution_"]',
  note: '[class*="_note_"]',
  failNote: '[class*="_failNote_"]',
  shortcuts: 'nav[aria-label="Map views"]',
  systems: "button[data-systems-button]",
  // Put away with a set that isn't the usual one, its name carries the count: "Show panel. Systems, 5 of 6 on the map".
  pane: 'button[aria-label^="Hide panel"], button[aria-label^="Show panel"]',
  glance: "button[data-floating-glance]",
  sheet: 'section[class*="_sheet_"]',
};
/** What a rider clicks: every one must receive the click itself. */
const CLICKABLE = [
  'a[aria-label="Caltrip home"]', 'button[aria-label^="North,"]', 'button[aria-label="Show where I am"]', 'button[aria-label="Zoom in"]',
  'button[aria-label="Zoom out"]', 'nav[aria-label="Map views"] a', '[class*="_attribution_"] a', 'section[class*="_sheet_"] > button',
  "button[data-systems-button]", 'button[aria-label^="Hide panel"]', 'button[aria-label^="Show panel"]', "button[data-floating-glance]",
];

async function open(page: Page, path: string, kind: string) {
  await page.clock.install({ time: EVENING });
  // Every system's trains, 200 marks of them (WP18): no control may be covered by a busy map.
  await routeLive(page, { network: withMarks(200) });
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  if (kind !== "station") {
    // MapLibre, which brings the controls column and the ScaleBar.
    await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
    await page.waitForSelector(CONTROLS.compass);
    await page.waitForSelector(CONTROLS.scale);
  }
}

/** The visible controls' boxes, and every pair (neither holding the other) that overlaps by more than half a pixel each way. */
async function overlaps(page: Page) {
  return page.evaluate((controls) => {
    const boxes = Object.entries(controls).flatMap(([name, sel]) => {
      const el = document.querySelector(sel);
      if (!el) return [];
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (style.visibility === "hidden" || style.display === "none" || r.width === 0 || r.height === 0) return [];
      return [{ name, el, r: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }];
    });
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].el.contains(boxes[j].el) || boxes[j].el.contains(boxes[i].el)) continue;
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
      await el.click({ trial: true, timeout: 10_000 });
    }
  }
}

async function clear(page: Page, when: string, expected: string[]) {
  const { seen, out } = await overlaps(page);
  expect(seen, when).toEqual(expect.arrayContaining(expected));
  expect(out, `overlapping controls ${when} (${seen.join(", ")})`).toEqual([]);
  await clickable(page);
}

const shell = '[class*="_shell_"]';

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    for (const { kind, path } of PAGES) {
      // Phones have a peek and a half-height sheet (the map's sheet has no full height); wide screens a side panel.
      for (const sheet of vp.name === "phone" ? (["peek", "half"] as const) : (["side"] as const)) {
        test(`${kind}, sheet ${sheet}: controls clear of each other and clickable, before and after moving the map`, { tag: `${kind} ${sheet}` === "bay peek" || `${kind} ${sheet}` === "station side" ? "@core" : [] }, async ({ page }) => {
          test.setTimeout(90_000);
          await open(page, path, kind);
          if (sheet === "half") {
            await page.getByRole("button", { name: "Show more of the sheet" }).click();
            await expect(page.locator("[data-sheet='half']")).toBeVisible();
          }
          await expect(page.locator(".site-header")).toBeHidden();
          await expect(page.locator(".site-footer")).toBeHidden();
          // Nothing from the rest of the page paints over the map: every point on a grid is the map's own.
          const strays = await page.evaluate(() => {
            const root = document.querySelector('[class*="_shell_"]');
            const out: string[] = [];
            for (let x = 8; x < innerWidth; x += 48) for (let y = 8; y < innerHeight; y += 48) {
              const top = document.elementFromPoint(x, y);
              if (top && !root?.contains(top)) out.push(`${x},${y}: ${top.tagName}.${top.getAttribute("class")}`);
            }
            return out;
          });
          expect(strays, "page parts over the map").toEqual([]);
          const base = ["back", "shortcuts", "sheet"];
          const mapped = kind === "station" ? base : [...base, "compass", "locate", "zoom", "scale", "attribution", ...(vp.name === "phone" ? ["systems"] : ["pane"])];
          await clear(page, "on arrival", mapped);
          if (kind === "station") return;

          // Turned 60 degrees.
          await page.evaluate(() => (window as unknown as { __caltripMap: { setBearing(b: number): void } }).__caltripMap.setBearing(60));
          await expect(page.locator(shell)).toHaveAttribute("data-bearing", "60");
          await clear(page, "after turning the map", mapped);

          // Zoomed in until it snaps to a station.
          if (kind === "bay") {
            await page.evaluate(() => (window as unknown as { __caltripMap: { jumpTo(o: object): void } }).__caltripMap.jumpTo({ center: [-122.1645, 37.4434], zoom: 11.6 }));
            for (let i = 0; i < 3 && !(await page.locator(shell).getAttribute("data-snapped")); i++) await page.getByRole("button", { name: "Zoom in" }).click();
            await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto");
          }
          await clear(page, "after the snap", mapped);

          // BART switched off: on a phone the Systems button opens the sheet to the switches first.
          if (vp.name === "phone") {
            await page.locator(CONTROLS.systems).click();
            // The sheet rises in real time while the page's clock is held: let it land before aiming at a switch.
            await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
          }
          await page.locator('[role="group"][aria-label="Systems"] button', { hasText: "BART" }).or(page.getByRole("switch", { name: /^BART/ })).first().click();
          await clear(page, "after switching BART off", mapped);

          // The first train picked (its mark on the map; the Area's list may have no train nearby).
          await page.locator("button[data-train]").first().evaluate((b: HTMLButtonElement) => b.click());
          await expect(page.getByRole("button", { name: /^Stop following train \d+$/ })).toHaveCount(1);
          await clear(page, "after picking a train", mapped);

          // The pane put away, the train still picked: its glance floats beside the column, the column at the edge.
          if (vp.name === "desktop") {
            await page.getByRole("button", { name: "Hide panel" }).click();
            await expect(page.locator(CONTROLS.glance)).toBeVisible();
            await clear(page, "with the pane put away", [...mapped.filter((c) => c !== "sheet"), "glance"]);
          }
        });
      }
    }
  });
}
