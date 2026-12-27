// The traffic layer (WP20, M6) at 1440×900 and 390×844: off at first and fetching nothing, under every transit line
// when on, saying where it is from and how old, a glow far out and lines close in, saying so when it can't be had,
// never talking to TomTom, kept across a reload, and covering no control. `http://live.test/traffic` answers with
// e2e/fixtures/traffic.json: the illustrative sample's stretches (traced from OpenStreetMap, not TomTom's data) with
// `source` set to `tomtom`, since a built site treats a replay as unavailable. Build with PUBLIC_E2E=1
// PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

const FIXTURE = readFileSync(new URL("./fixtures/traffic.json", import.meta.url), "utf8");
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;
const TRANSIT = ["bus-corridors", "system-casing", "system-lines", "caltrain-casing", "caltrain", "system-stops", "stations"];
const TRAFFIC = ["traffic-heat", "traffic-lines"];
const shell = '[class*="_shell_"]';
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
/** TRAFFIC_SHOTS=<dir> keeps a screenshot of each size and theme with the layer on (docs/handoff/traffic). */
const SHOTS = process.env.TRAFFIC_SHOTS;

type Answer = { status: number; body: string };
const ok: Answer = { status: 200, body: FIXTURE };

async function open(page: Page, answer: Answer = ok) {
  const asked: string[] = [];
  const everything: Request[] = [];
  page.on("request", (r) => everything.push(r));
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  // Registered after routeLive, so it answers /traffic first.
  await page.route(`${LIVE}/traffic`, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: answer.status, headers: { "access-control-allow-origin": "*" }, contentType: "application/geo+json", body: answer.body });
  });
  await page.goto("/map/");
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  return { asked, everything };
}

const toggle = (page: Page) => page.getByRole("switch", { name: /^Slow roads, cars only/ });

async function switchOn(page: Page, phone: boolean) {
  // The phone's sheet peeks: the switch is below the systems, so the sheet comes up first.
  if (phone && !(await page.locator("[data-sheet='half']").count())) await page.getByRole("button", { name: "Show more of the sheet" }).click();
  await toggle(page).scrollIntoViewIfNeeded();
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-checked", "true");
}

type MapHandle = {
  getStyle(): { layers: { id: string }[] };
  getLayer(id: string): { minzoom?: number; maxzoom?: number } | undefined;
  getZoom(): number;
  jumpTo(o: object): void;
  queryRenderedFeatures(o: { layers: string[] }): unknown[];
  isStyleLoaded(): boolean;
  loaded(): boolean;
};
const layerIds = (page: Page) => page.evaluate(() => (window as unknown as { __caltripMap: MapHandle }).__caltripMap.getStyle().layers.map((l) => l.id));

async function linesDrawn(page: Page, center: [number, number], zoom: number) {
  await page.evaluate(({ center, zoom }) => (window as unknown as { __caltripMap: MapHandle }).__caltripMap.jumpTo({ center, zoom, bearing: 0 }), { center, zoom });
  await page.waitForFunction(() => (window as unknown as { __caltripMap: MapHandle }).__caltripMap.loaded());
  return page.evaluate(() => {
    const m = (window as unknown as { __caltripMap: MapHandle }).__caltripMap;
    const z = m.getZoom();
    const inRange = (id: string) => {
      const l = m.getLayer(id);
      return Boolean(l) && z >= (l?.minzoom ?? 0) && z < (l?.maxzoom ?? 24);
    };
    return { heat: inRange("traffic-heat"), lines: inRange("traffic-lines"), rendered: m.queryRenderedFeatures({ layers: ["traffic-lines"] }).length };
  });
}

for (const vp of VIEWPORTS) {
  const phone = vp.name === "phone";
  test.describe(`traffic, ${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("traffic is off at first and nothing is fetched", async ({ page }) => {
      const { asked } = await open(page);
      if (phone) await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(toggle(page)).toHaveAttribute("aria-checked", "false");
      await page.clock.runFor(120_000);
      expect(asked).toEqual([]);
      expect((await layerIds(page)).filter((id) => TRAFFIC.includes(id))).toEqual([]);
    });

    test("switching it on draws it under every transit line", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      await open(page);
      const before = await layerIds(page);
      await switchOn(page, phone);
      await expect.poll(async () => (await layerIds(page)).filter((id) => TRAFFIC.includes(id))).toEqual(TRAFFIC);
      const ids = await layerIds(page);
      for (const t of TRAFFIC) for (const x of TRANSIT) expect(ids.indexOf(t), `${t} under ${x}`).toBeLessThan(ids.indexOf(x));
      // Nothing else changed: every other layer is still there, in its order.
      expect(ids.filter((id) => !TRAFFIC.includes(id))).toEqual(before);
    });

    test("the note says where it is from and how old; TomTom is credited", async ({ page }) => {
      await open(page);
      await switchOn(page, phone);
      await expect(page.getByText("From TomTom, 2 min ago")).toBeVisible();
      for (const w of ["Slower than usual", "Much slower", "Crawling", "Closed"]) await expect(page.getByText(w, { exact: true })).toBeVisible();
      await expect(page.locator('[class*="_attribution_"]')).toContainText("© OpenStreetMap contributors");
      await expect(page.locator('[class*="_attribution_"]')).toContainText("© TomTom");
    });

    test("zoomed out it is a glow, zoomed in it is lines", async ({ page }) => {
      await open(page);
      await switchOn(page, phone);
      await expect.poll(async () => (await layerIds(page)).includes("traffic-lines")).toBe(true);
      // I-880 between Oakland and San Leandro, one of the fixture's stretches.
      const far = await linesDrawn(page, [-122.2, 37.75], 9.5);
      expect(far).toMatchObject({ heat: true, lines: false, rendered: 0 });
      const near = await linesDrawn(page, [-122.2, 37.75], 12);
      expect(near).toMatchObject({ heat: false, lines: true });
      expect(near.rendered).toBeGreaterThan(0);
    });

    test("a 503 says traffic isn't available and the map is otherwise unchanged", { tag: vp.width === 1440 ? "@core" : [] }, async ({ page }) => {
      const { asked } = await open(page, { status: 503, body: '{"error":"traffic unavailable"}' });
      const before = await layerIds(page);
      await switchOn(page, phone);
      await expect(page.getByText("Not available right now")).toBeVisible();
      await expect(toggle(page)).toBeEnabled();
      await expect(page.locator('[class*="_attribution_"]')).not.toContainText("TomTom");
      expect((await layerIds(page)).filter((id) => !TRAFFIC.includes(id))).toEqual(before);
      // Once a minute, whatever the answer: never sooner.
      await page.clock.runFor(30_000);
      expect(asked).toHaveLength(1);
      await page.clock.runFor(31_000);
      await expect.poll(() => asked.length).toBe(2);
      // And it can be switched off again.
      await toggle(page).click();
      await expect(toggle(page)).toHaveAttribute("aria-checked", "false");
      await expect(page.getByText("Not available right now")).toHaveCount(0);
    });

    test("a 404 (the service before it has the route) says the same", async ({ page }) => {
      await open(page, { status: 404, body: "404 page not found" });
      await switchOn(page, phone);
      await expect(page.getByText("Not available right now")).toBeVisible();
    });

    test("a built site treats a replayed file as unavailable", async ({ page }) => {
      await open(page, { status: 200, body: JSON.stringify({ ...JSON.parse(FIXTURE), source: "replay", attribution: "Illustrative" }) });
      await switchOn(page, phone);
      await expect(page.getByText("Not available right now")).toBeVisible();
    });

    test("the page never talks to TomTom", async ({ page }) => {
      const { everything } = await open(page);
      await switchOn(page, phone);
      await expect(page.getByText("From TomTom, 2 min ago")).toBeVisible();
      await linesDrawn(page, [-122.2, 37.75], 12);
      expect(everything.map((r) => new URL(r.url()).hostname).filter((h) => h === "tomtom.com" || h.endsWith(".tomtom.com"))).toEqual([]);
    });

    test("the choice survives a reload", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      const { asked } = await open(page);
      await switchOn(page, phone);
      await expect.poll(() => asked.length).toBeGreaterThan(0);
      const n = asked.length;
      await page.reload();
      await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
      if (phone) await page.getByRole("button", { name: "Show more of the sheet" }).click();
      await expect(toggle(page)).toHaveAttribute("aria-checked", "true");
      await expect.poll(() => asked.length).toBeGreaterThan(n);
    });

    for (const theme of ["light", "dark"] as const) {
      test(`axe finds nothing with the layer on (${theme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await open(page);
        await switchOn(page, phone);
        await expect(page.getByText("From TomTom, 2 min ago")).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true });
          await page.waitForFunction(() => (window as unknown as { __caltripMap: MapHandle }).__caltripMap.loaded());
          await page.screenshot({ path: join(SHOTS, `bay-${vp.width}-${theme}.png`) });
          // Close in on I-880 between Oakland and San Leandro, where the glow has become lines.
          await linesDrawn(page, [-122.2, 37.755], 12.2);
          await page.screenshot({ path: join(SHOTS, `near-${vp.width}-${theme}.png`) });
        }
      });
    }

    test("no control is covered with the layer on", async ({ page }) => {
      await open(page);
      await switchOn(page, phone);
      await expect(page.getByText("From TomTom, 2 min ago")).toBeVisible();
      const CONTROLS: Record<string, string> = {
        back: 'a[aria-label="Caltrip home"]', compass: 'button[aria-label^="North,"]', locate: 'button[aria-label="Show where I am"]',
        zoom: 'nav[aria-label="Map zoom"]', scale: '[class*="_scale_"]', attribution: '[class*="_attribution_"]',
        shortcuts: 'nav[aria-label="Map views"]', sheet: 'section[class*="_sheet_"]',
      };
      const out = await page.evaluate((controls) => {
        const boxes = Object.entries(controls).flatMap(([name, sel]) => {
          const el = document.querySelector(sel);
          const r = el?.getBoundingClientRect();
          return el && r && r.width && r.height ? [{ name, el, r }] : [];
        });
        const bad: string[] = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          if (boxes[i].el.contains(boxes[j].el) || boxes[j].el.contains(boxes[i].el)) continue;
          const a = boxes[i].r, b = boxes[j].r;
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) bad.push(`${boxes[i].name} × ${boxes[j].name}`);
        }
        return bad;
      }, CONTROLS);
      expect(out).toEqual([]);
      for (const sel of ['button[aria-label="Zoom in"]', 'button[aria-label="Zoom out"]', '[class*="_attribution_"] a', 'nav[aria-label="Map views"] a']) {
        const all = page.locator(sel);
        for (let i = 0; i < (await all.count()); i++) if (await all.nth(i).isVisible()) await all.nth(i).click({ trial: true, timeout: 3_000 });
      }
      await toggle(page).click({ trial: true, timeout: 3_000 });
    });
  });
}
