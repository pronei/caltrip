// Lines (WP30, #268): the Bay's six systems as one diagram at /map/lines/, the map's fourth view. It draws without
// tiles or MapLibre, scrolls both ways by finger, pointer and keyboard, steps three sizes with Zoom in and out, follows
// the system switches, and a Caltrain stop picked on it has its Area a link away on its card (WP31; its picks and the
// strip are map-lines-live.spec.ts's). Without script the diagram is the page's HTML at the Lines size, and a Caltrain
// stop's link opens its Area. Nothing here reads window.__caltripMap, so it runs on any build; CI's e2e build is the
// usual one.
import { readdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { pressStation } from "./lines";
import { EVENING, routeLive } from "./live";

// The site's service worker fetches the chunks once it controls the page, and page.route doesn't see its requests.
test.use({ serviceWorkers: "block" });

const shell = '[class*="_shell_"]';
const region = (page: Page) => page.getByRole("region", { name: /^Diagram of Bay Area rail lines and ferries\. It scrolls\./ });
const diagram = (page: Page) => page.locator("[data-lines-region] [data-diagram]");
const views = (page: Page) => page.getByRole("navigation", { name: "Map views" });
const sizeNav = (page: Page) => page.getByRole("navigation", { name: "Diagram size" });
const zoom = (page: Page, name: "Zoom in" | "Zoom out") => sizeNav(page).getByRole("button", { name, exact: true });
const said = (page: Page) => page.locator("[data-size-said]");
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
/** Tiles (the dev fixture or PMTILES_URL's) and MapLibre's own chunks: none is asked for while Lines is shown. */
const MAP_ASSET = /\.pmtiles(\?|$)|\/_astro\/(maplibre-gl|controller)[.-]/;

/** The page, hydrated (the island has replaced its server render), with the map's requests recorded. */
async function open(page: Page, path = "/map/lines/") {
  const asked: string[] = [];
  page.on("request", (r: Request) => void (MAP_ASSET.test(r.url()) && asked.push(r.url())));
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return asked;
}
const axe = async (page: Page, what: string) => {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), what).toEqual([]);
};
const scroll = (page: Page) => page.locator("[data-lines-region]").evaluate((r) => ({ left: r.scrollLeft, top: r.scrollTop }));

for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`at ${vp.width}×${vp.height}, ${theme}`, () => {
      test.use({ viewport: vp, colorScheme: theme });

      test("draws without tiles or an attribution line, opens at San Francisco, and passes axe at each size", async ({ page }) => {
        const asked = await open(page);
        await expect(region(page)).toBeVisible();
        // The live drawing (with its trains' layer) has replaced the page's own before anything is measured on it.
        await expect(page.locator("[data-lines-region] [data-trains]")).toBeAttached({ timeout: 20_000 });
        await expect(diagram(page)).toHaveAttribute("data-size", "lines");
        await expect(page.locator("[data-lines-region] path[data-line]").first()).toBeVisible();
        await expect(page.getByText("© OpenStreetMap contributors")).toHaveCount(0);
        // No Compass and no "Show where I am": the diagram keeps no geography to claim.
        await expect(page.getByRole("button", { name: "Show where I am" })).toHaveCount(0);
        // San Francisco's mark is in view, near the top of the region, clear of the header.
        const sf = (await page.locator('[data-lines-region] a[data-station="san-francisco"] path').first().boundingBox())!;
        expect(sf.x).toBeGreaterThan(0);
        expect(sf.x + sf.width).toBeLessThan(vp.width);
        expect(sf.y).toBeGreaterThan(72);
        expect(sf.y).toBeLessThan(vp.height / 2);
        for (const step of [null, "Zoom out", "Zoom in", "Zoom in"] as const) {
          if (step) await zoom(page, step).click();
          await axe(page, `${await diagram(page).getAttribute("data-size")}`);
        }
        await expect(diagram(page)).toHaveAttribute("data-size", "stops");
        expect(asked, "no tile or MapLibre request on Lines").toEqual([]);
      });
    });
  }
}

test.describe("the four shortcuts", () => {
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`go where they say and mark the one shown, at ${vp.width}`, { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page);
      const link = (name: string) => views(page).getByRole("link", { name, exact: true });
      // Lines first, Bay beside Area (the owner's review, 2026-12-15).
      await expect(views(page).getByRole("link")).toHaveText(["Lines", "Bay", "Area", "Station"]);
      await expect(link("Lines")).toHaveAttribute("aria-current", "page");
      await expect(link("Lines")).toHaveAttribute("href", "/map/lines/");
      await expect(page).toHaveTitle("Lines · Live map · Caltrip");

      // Bay: the map, in place, with MapLibre fetched now.
      await link("Bay").click();
      await expect(page).toHaveURL(/\/map\/$/);
      await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
      await expect(link("Bay")).toHaveAttribute("aria-current", "page");
      await expect(region(page)).toHaveCount(0);
      await expect(page.getByText("© OpenStreetMap contributors")).toBeVisible();

      // Back to Lines from the map: on this page the island's own children (the page's drawing) are shown again, and
      // the map waits hidden.
      await link("Lines").click();
      await expect(page).toHaveURL(/\/map\/lines\/$/);
      await expect(link("Lines")).toHaveAttribute("aria-current", "page");
      await expect(diagram(page)).toHaveAttribute("data-size", "lines");
      await expect(page.getByText("© OpenStreetMap contributors")).toHaveCount(0);

      // Area and Station: the home station's.
      await link("Area").click();
      await expect(page).toHaveURL(/\/map\/[a-z0-9-]+\/$/);
      await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeVisible();
      await link("Lines").click();
      await link("Station").click();
      await expect(page).toHaveURL(/\/platforms\/$/);
      await expect(link("Station")).toHaveAttribute("aria-current", "page");
    });
  }

  test("the control is 320 × 44 at 390, four links of 80 with 35px either side", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const box = (await views(page).boundingBox())!;
    expect(box.width).toBeCloseTo(320, 0);
    expect(box.height).toBeCloseTo(44, 0);
    expect(box.x).toBeCloseTo(35, 0);
  });
});

test.describe("size", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Zoom in and out step network, lines and stops and back, keep the middle, and say why they do nothing at an end", async ({ page }) => {
    await open(page);
    const middle = async () => {
      // The drawing's point in the region's middle, in its own units.
      return page.locator("[data-lines-region]").evaluate((r) => {
        const d = r.querySelector("[data-diagram]")!.getBoundingClientRect(), b = r.getBoundingClientRect();
        const k = { network: 0.5, lines: 1, stops: 2 }[r.querySelector("[data-diagram]")!.getAttribute("data-size") as "lines"];
        return { u: (b.left + r.clientWidth / 2 - d.left) / k, v: (b.top + r.clientHeight / 2 - d.top) / k };
      });
    };
    const before = await middle();
    await zoom(page, "Zoom in").click();
    await expect(diagram(page)).toHaveAttribute("data-size", "stops");
    await expect(said(page)).toHaveText("Every stop, size 3 of 3.");
    const after = await middle();
    expect(Math.abs(after.u - before.u)).toBeLessThan(2);
    expect(Math.abs(after.v - before.v)).toBeLessThan(2);
    await expect(zoom(page, "Zoom in")).toHaveAttribute("aria-disabled", "true");
    await expect(zoom(page, "Zoom in")).toHaveAccessibleDescription("This is every stop. There is no larger size.");
    // Pressed anyway (by the keyboard: Playwright won't click a control marked aria-disabled), it says why.
    await zoom(page, "Zoom in").press("Enter");
    await expect(diagram(page)).toHaveAttribute("data-size", "stops");
    await expect(said(page)).toHaveText("This is every stop. There is no larger size.");

    await zoom(page, "Zoom out").click();
    await expect(diagram(page)).toHaveAttribute("data-size", "lines");
    await expect(said(page)).toHaveText("Lines, size 2 of 3.");
    await zoom(page, "Zoom out").click();
    await expect(diagram(page)).toHaveAttribute("data-size", "network");
    await expect(zoom(page, "Zoom out")).toHaveAttribute("aria-disabled", "true");
    await expect(zoom(page, "Zoom out")).toHaveAccessibleDescription("This is the whole network. There is no smaller size.");
    await expect(zoom(page, "Zoom in")).not.toHaveAttribute("aria-disabled");
    // Whole network names only ends, joins and rank 0: no station name that Lines adds shows.
    await expect(page.locator('[data-lines-region] [data-name-of][data-from="lines"]').first()).toBeHidden();
    await zoom(page, "Zoom out").press("Enter");
    await expect(said(page)).toHaveText("This is the whole network. There is no smaller size.");
  });

  test("with motion, a step Glides: the drawing lands at its size with every name shown", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page);
    // Every change to the region's data-hold and data-glide, in order (the Depart is a Roll: too short to poll for).
    await page.locator("[data-lines-region]").evaluate((r) => {
      const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
      new MutationObserver(() => {
        const at = `${r.getAttribute("data-hold") ?? "-"}${r.hasAttribute("data-glide") ? "+glide" : ""}`;
        if (seen.at(-1) !== at) seen.push(at);
      }).observe(r, { attributes: true, attributeFilter: ["data-hold", "data-glide"] });
    });
    await zoom(page, "Zoom out").click();
    await expect(diagram(page)).toHaveAttribute("data-size", "network");
    await expect(page.locator("[data-lines-region]")).not.toHaveAttribute("data-hold", /./, { timeout: 2_000 });
    // Names Depart first (held at the size they are going to), then the Glide runs with the old size's names held,
    // then both go (the hold and the Glide are set in one task, so the observer sees them together).
    expect(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)).toEqual(["network", "lines+glide", "-"]);
    // The page's clock is installed (timers run on it) and the transition on the document's timeline, so the Glide may
    // still be finishing here: it lands at its own size, untransformed.
    await expect.poll(() => diagram(page).evaluate((d) => getComputedStyle(d).transform), { timeout: 2_000 }).toBe("none");
    expect(await page.locator('[data-lines-region] [data-name-of][data-from="network"]').first().evaluate((n) => getComputedStyle(n).opacity)).toBe("1");
  });

  test("with motion, the names Depart over a Roll before the size changes, and the Glide lasts a Stop before they Arrive", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page);
    // The step's timers on the page's clock, held still: the build's CSS has the tokens in seconds (.18s, .32s).
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
    const r = page.locator("[data-lines-region]");
    await zoom(page, "Zoom out").click();
    await page.clock.runFor(100);
    // In the Roll (180 ms): the names Whole network doesn't show are leaving, and the size hasn't changed.
    await expect(diagram(page)).toHaveAttribute("data-size", "lines");
    await expect(r).toHaveAttribute("data-hold", "network");
    await expect(r).not.toHaveAttribute("data-glide");
    await page.clock.runFor(100);
    // The Glide (a Stop, 320 ms from 180), with the Lines size's names held.
    await expect(diagram(page)).toHaveAttribute("data-size", "network");
    await expect(r).toHaveAttribute("data-glide", "");
    await expect(r).toHaveAttribute("data-hold", "lines");
    await page.clock.runFor(200);
    await expect(r).toHaveAttribute("data-glide", "");
    await page.clock.runFor(200);
    // Landed: the hold and the Glide go together, and the names of the new size Arrive.
    await expect(r).not.toHaveAttribute("data-glide");
    await expect(r).not.toHaveAttribute("data-hold");
  });
});

test.describe("the keyboard", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the region is one tab stop after the header (its way back, then where the trains come from): the arrow keys scroll it, + and − step the size", { tag: "@core" }, async ({ page }) => {
    await open(page);
    // The label is plain text until its chunk is here; then it is a button, and a stop.
    const label = page.getByRole("button", { name: /Where this data comes from$/ });
    await expect(label).toBeVisible();
    await page.getByRole("link", { name: "Caltrip home" }).focus();
    await page.keyboard.press("Tab");
    await expect(label).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(region(page)).toBeFocused();
    // The Caltrain stops' links aren't tab stops once script runs: the next stop is the zoom buttons.
    await expect(page.locator("[data-lines-region] a[data-station]").first()).toHaveAttribute("tabindex", "-1");
    await page.keyboard.press("Tab");
    await expect(zoom(page, "Zoom in")).toBeFocused();
    await region(page).focus();
    const start = await scroll(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await scroll(page)).top).toBeGreaterThan(start.top);
    await expect.poll(async () => (await scroll(page)).left).toBeGreaterThan(start.left);
    await page.keyboard.press("+");
    await expect(diagram(page)).toHaveAttribute("data-size", "stops");
    await page.keyboard.press("-");
    await page.keyboard.press("-");
    await expect(diagram(page)).toHaveAttribute("data-size", "network");
    await expect(region(page)).toBeFocused();
  });
});

test.describe("systems", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("switching BART off removes its strokes and leaves Millbrae a Caltrain stop; on again, it is back", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const millbrae = page.locator('[data-lines-region] [data-station="millbrae"]');
    await expect(millbrae).toHaveAttribute("data-join", /\S+ \S+/);
    expect(await page.locator('[data-lines-region] path[data-line][data-system="bart"]').count()).toBeGreaterThan(0);
    // The Bay's pane arrives after hydration; its switch, under the pane's On the map tab.
    await page.locator("#map-pane").getByRole("tab", { name: "On the map" }).click();
    await page.getByRole("switch", { name: /^BART/ }).click();
    await expect(page.locator('[data-lines-region] path[data-line][data-system="bart"]')).toHaveCount(0);
    await expect(millbrae).toHaveAttribute("data-system", "caltrain");
    await expect(millbrae).not.toHaveAttribute("data-join");
    await page.getByRole("switch", { name: /^BART/ }).click();
    await expect(millbrae).toHaveAttribute("data-join", /\S+ \S+/);
  });

  test("Caltrain off and on again leaves its stops' links out of the tab order: the region stays one tab stop", async ({ page }) => {
    await open(page);
    const inTabOrder = page.locator('[data-lines-region] a[data-station]:not([tabindex="-1"])');
    await expect(inTabOrder).toHaveCount(0);
    await page.locator("#map-pane").getByRole("tab", { name: "On the map" }).click();
    await page.getByRole("switch", { name: /^Caltrain/ }).click();
    await page.getByRole("switch", { name: /^Caltrain/ }).click();
    await expect(page.locator('[data-lines-region] a[data-station="san-francisco"]')).toBeAttached();
    await expect(inTabOrder).toHaveCount(0);
    await region(page).focus();
    await page.keyboard.press("Tab");
    await expect(zoom(page, "Zoom in")).toBeFocused();
  });

  test("a system switched on while on Lines is drawn, and the pane says nothing about the hidden map: no Off screen, no Show it", async ({ page }) => {
    await open(page);
    // Through an Area with the map up (the camera moves off the Bay framing), then back to Lines: Palo Alto picked on
    // the drawing, then its card's link to its Area.
    // Pressed where it is painted: a Caltrain train's target may lie over the link (lines/Trains.tsx hands such a press on).
    await expect(page.locator("[data-lines-region] [data-trains]")).toBeAttached({ timeout: 20_000 });
    await pressStation(page, "palo-alto");
    await page.locator("#map-pane").getByRole("link", { name: "Palo Alto’s area" }).click();
    await expect(page).toHaveURL(/\/map\/palo-alto\/$/);
    await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
    await views(page).getByRole("link", { name: "Lines", exact: true }).click();
    await expect(page).toHaveURL(/\/map\/lines\/$/);
    await page.locator("#map-pane").getByRole("tab", { name: "On the map" }).click();
    await page.getByRole("switch", { name: /^Ferries/ }).click();
    await expect(page.locator('[data-lines-region] path[data-line][data-system="ferry"]').first()).toBeAttached();
    await expect(page.locator("#map-pane")).not.toContainText("Off screen");
    await expect(page.locator("#map-pane").getByRole("button", { name: /^Show it/ })).toHaveCount(0);
  });

  test("with the Bay's pane missing, the head stops saying the timetable is loading once it is in", async ({ page }) => {
    await page.route(/\/_astro\/bay\.[\w-]+\.js$/, (r) => r.abort());
    await open(page);
    await expect(page.locator("#map-pane")).toContainText("The Bay's trains and stations couldn't load here");
    await expect(page.locator("#map-pane")).not.toContainText("Loading the timetable");
  });

  test("a rider's switches from an earlier visit are drawn after hydration", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("caltrip.mapSystems", JSON.stringify({ caltrain: true, bart: true, vta: false, muni: false, ferry: true, rail: true })));
    await open(page);
    await expect(page.locator('[data-lines-region] path[data-line][data-system="ferry"]').first()).toBeAttached();
    await expect(page.locator('[data-lines-region] path[data-line][data-system="muni"]')).toHaveCount(0);
    await expect(page.locator('[data-lines-region] path[data-line][data-system="vta"]')).toHaveCount(0);
  });
});

/**
 * The names the drawing shows at its size, as drawn: each one's box (its glyphs' box less the font's space above and
 * below the letters), every pair that overlaps, and every name a drawn stroke passes through (the stroke's middle
 * sampled every 2 units, widened by half its width).
 */
const drawnNames = (page: Page) => page.locator("[data-lines-region] [data-diagram] > svg").evaluate((svg: SVGSVGElement) => {
  const shown = (el: Element) => getComputedStyle(el).display !== "none" && !el.closest('[style*="display: none"]');
  const names = [...svg.querySelectorAll<SVGTextElement>("[data-name-of]")].filter(shown).map((t) => {
    const b = t.getBBox(), inset = b.height * 0.18 / Math.max(1, t.querySelectorAll("tspan").length || 1);
    return { id: t.getAttribute("data-name-of")!, x0: b.x, x1: b.x + b.width, y0: b.y + inset, y1: b.y + b.height - inset };
  });
  const overlaps: string[] = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i]!, b = names[j]!;
    if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) overlaps.push(`${a.id}/${b.id}`);
  }
  const crossings = new Set<string>();
  // A tie's outer path (its ink) counts as a stroke as much as a line's.
  for (const p of svg.querySelectorAll<SVGPathElement>("path[data-line], path[data-trunk], [data-tie] > path:first-child")) {
    if (!shown(p)) continue;
    const hw = parseFloat(getComputedStyle(p).strokeWidth) / 2, len = p.getTotalLength();
    const what = p.getAttribute("data-line") ?? p.getAttribute("data-trunk") ?? `tie ${p.parentElement?.getAttribute("data-tie")}`;
    for (let s = 0; s <= len; s += 2) {
      const q = p.getPointAtLength(s);
      for (const n of names) if (q.x > n.x0 - hw && q.x < n.x1 + hw && q.y > n.y0 - hw && q.y < n.y1 + hw) crossings.add(`${n.id} × ${what}`);
    }
  }
  return { ids: names.map((n) => n.id), overlaps, crossings: [...crossings] };
});

test.describe("every system on (the owner's review, 2026-12-15)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const ALL = { caltrain: true, bart: true, vta: true, muni: true, ferry: true, rail: true };

  test("at each size no name overlaps another or crosses a stroke, and at Lines only a connecting ferry terminal is named", async ({ page }) => {
    await page.addInitScript((all) => localStorage.setItem("caltrip.mapSystems", JSON.stringify(all)), ALL);
    await open(page);
    await expect(page.locator('[data-lines-region] path[data-line][data-system="ferry"]').first()).toBeAttached();
    await expect(page.locator('[data-lines-region] path[data-line][data-system="rail"]').first()).toBeAttached();
    const ferries = (ids: string[]) => ids.filter((id) => id.startsWith("ferry:")).sort();
    for (const step of [null, "Zoom out", "Zoom in", "Zoom in"] as const) {
      if (step) await zoom(page, step).click();
      const size = await diagram(page).getAttribute("data-size");
      const got = await drawnNames(page);
      expect(got.overlaps, `names overlapping at ${size}`).toEqual([]);
      expect(got.crossings, `names a stroke crosses at ${size}`).toEqual([]);
      if (size === "lines") expect(ferries(got.ids)).toEqual(["ferry:san-francisco-ferry-terminal"]);
      else expect(ferries(got.ids).length, `ferry names at ${size}`).toBeGreaterThanOrEqual(14);
    }
    // A ferry terminal's name is shortened on the drawing ("Oakland"), its full name kept in the network file's words.
    await expect(page.locator('[data-lines-region] [data-name-of="ferry:7209"]')).toHaveText("Oakland");
  });
});

test.describe("Caltrain stops", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a Caltrain stop on the drawing picks the station; its card's link opens its Area, in place", { tag: "@core" }, async ({ page }) => {
    await open(page);
    // Pressed where it is painted: a Caltrain train's target may lie over the link (lines/Trains.tsx hands such a press on).
    await expect(page.locator("[data-lines-region] [data-trains]")).toBeAttached({ timeout: 20_000 });
    await pressStation(page, "palo-alto");
    // With script the link picks the station (WP31): the address keeps Lines and says the pick.
    await expect(page).toHaveURL(/\/map\/lines\/\?stop=caltrain(%3A|:)palo-alto$/);
    const card = page.locator('#map-pane section[aria-label="The station you picked"]');
    await expect(card.getByRole("heading", { name: "Palo Alto" })).toBeVisible();
    await card.getByRole("link", { name: "Palo Alto’s area" }).click();
    await expect(page).toHaveURL(/\/map\/palo-alto\/$/);
    await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeVisible();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto");
  });

  test("without script the diagram is there at the Lines size, and a Caltrain stop's link opens its Area", { tag: "@core" }, async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/map/lines/");
    await expect(diagram(page)).toHaveAttribute("data-size", "lines");
    await expect(region(page)).toBeVisible();
    const link = page.locator('[data-lines-region] a[data-station="millbrae"]');
    await expect(link).not.toHaveAttribute("tabindex");
    await expect(page.getByText("The trains and stations are listed on")).toBeVisible();
    // The size steps need script, so they aren't there without it.
    await expect(zoom(page, "Zoom in")).toBeHidden();
    await link.click();
    await expect(page).toHaveURL(/\/map\/millbrae\/$/);
    await ctx.close();
  });
});

// The phone's sheet: its glance is a button, so what stands in for the Bay's glance until the Bay mode arrives has no link.
test.describe("the phone's glance", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const glance = (page: Page) => page.locator("[data-sheet-glance]");

  for (const theme of ["light", "dark"] as const) {
    test(`without script, in ${theme}, says what needs script and holds no link`, async ({ browser }) => {
      const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 }, colorScheme: theme });
      const page = await ctx.newPage();
      await page.goto("/map/lines/");
      await expect(glance(page)).toBeVisible();
      await expect(glance(page)).toContainText("Trains on the Bay now");
      await expect(glance(page)).toContainText("Train positions need script");
      await expect(glance(page).locator("a, button, input, select")).toHaveCount(0);
      await ctx.close();
    });
  }

  test("before the island hydrates, the sheet's body is reached by keyboard: axe's scrollable-region-focusable passes", async ({ page }) => {
    // The page as the server renders it, held there: the island's entry waits until axe has run. At peek the glance
    // fills the sheet, so the body scrolls its stand-in; the kit Sheet gives it a tab stop only once hydrated.
    let release!: () => void;
    const held = new Promise<void>((ok) => (release = ok));
    await page.route(/\/_astro\/BayMapLines\.[\w-]+\.js$/, async (route) => { await held; await route.continue(); });
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/lines/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("astro-island[ssr]")).not.toHaveCount(0);
    const before = await new AxeBuilder({ page }).withRules(["scrollable-region-focusable"]).analyze();
    expect(before.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), "before hydration").toEqual([]);
    // What reaches it: the stand-in's link to where the same lists are.
    await expect(page.locator("#map-pane [data-sheet-glance] ~ div").getByRole("link", { name: "the Bay map" })).toBeVisible();
    await expect(page.locator("astro-island[ssr]")).not.toHaveCount(0);
    release();
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await axe(page, "after hydration");
  });

  test("with the timetable and the Bay's pane failed, says the timetable couldn't load, holds no link and passes axe", async ({ page }) => {
    // The Bay's mode and the Area's (either brings pane/Glance in its place).
    await page.route(/\/_astro\/(bay|area)\.[\w-]+\.js$/, (r) => r.abort());
    await page.route("**/map/timetable.json", (route) => route.fulfill({ status: 500, body: "test: no timetable" }));
    await open(page);
    await expect(glance(page)).toContainText("The timetable couldn’t load here");
    await expect(glance(page).locator("a, button, input, select")).toHaveCount(0);
    await axe(page, "the glance after a failed timetable");
  });
});

test.describe("from the Bay", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("“Every line, stop by stop”, under Caltrain trains now, opens Lines in place", async ({ page }) => {
    await open(page, "/map/");
    const trains = page.locator("section[data-trains]");
    const link = trains.getByRole("link", { name: "Every line, stop by stop" });
    await expect(link).toHaveAttribute("href", "/map/lines/");
    await link.click();
    await expect(page).toHaveURL(/\/map\/lines\/$/);
    await expect(diagram(page)).toHaveAttribute("data-size", "lines");
    await expect(page.locator('[data-lines-region] a[data-station="san-francisco"]')).toBeAttached();
  });
});

// The layout is drawn on the server and fetched as /map/diagram.json: no script carries it.
test("no script on the site carries the layout's stations", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../packages/data/diagram/layout.json", import.meta.url), "utf8")) as { stations: Record<string, unknown>; omitted: Record<string, string> };
  const ids = [...Object.keys(layout.stations), ...Object.keys(layout.omitted)].filter((id) => id.includes(":"));
  expect(ids.length).toBeGreaterThan(100);
  const dir = new URL("../dist/_astro/", import.meta.url);
  const scripts = readdirSync(dir).filter((f) => f.endsWith(".js"));
  expect(scripts.length).toBeGreaterThan(0);
  for (const f of scripts) {
    const text = readFileSync(new URL(f, dir), "utf8");
    const found = ids.filter((id) => text.includes(`"${id}"`) || text.includes(`\`${id}\``));
    expect(found, f).toEqual([]);
  }
});
