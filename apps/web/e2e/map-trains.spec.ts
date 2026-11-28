// Every system's trains on the map (WP18, Map M4): marks from the network view on every switched-on system, moving
// between reports by the service's clock, still under reduced motion; any train picked by a tap; Caltrain's chips on
// their dots; the Area sheet's connecting departures; and Caltrain from the vehicles stream when the service has no
// network view. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { expect, test, type Page } from "@playwright/test";
import type { NetworkView } from "@caltrip/data/live/browser";
import { LIVE } from "./live";
import { AS_OF, CONNECTIONS_MILLBRAE, NETWORK, withMarks } from "./fixtures/marks";

type Drawn = { id: string; system: string; at: [number, number]; alongM: number; standing: boolean; picked: boolean; source: string };
type W = Window & { __caltripTrains(): Drawn[]; __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement; getPaintProperty(l: string, p: string): unknown; queryRenderedFeatures(o: object): { properties: Record<string, unknown> }[] } };

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;

/**
 * The live service for these tests: /now and /sse for each view, the stream a snapshot and then a heartbeat with the
 * service's clock (`serviceAt` ms, moving on in real time from when this is called), and `network: null` answering
 * `not-found`, as a service older than the network view does.
 */
async function serve(page: Page, views: Record<string, unknown>, serviceAt = AS_OF) {
  const started = Date.now();
  await page.route(`${LIVE}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const sse = /^\/sse\/(.+)$/.exec(path), now = /^\/now\/(.+)$/.exec(path);
    const topic = decodeURIComponent((sse ?? now)?.[1] ?? "");
    const headers = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (topic in views && views[topic] === null) {
      if (now) return route.fulfill({ status: 404, headers, body: "network data not loaded" });
      return route.fulfill({ status: 200, headers, contentType: "text/event-stream", body: "retry: 600000\nevent: not-found\ndata: {}\n\n" });
    }
    const view = views[topic];
    if (!view) return route.fulfill({ status: 503, body: "test: no live service" });
    if (now) return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(view) });
    const clock = new Date(serviceAt + (Date.now() - started)).toISOString();
    return route.fulfill({
      status: 200,
      headers: { ...headers, "cache-control": "no-cache" },
      contentType: "text/event-stream",
      body: `retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\nevent: heartbeat\ndata: ${JSON.stringify({ now: clock })}\n\n`,
    });
  });
}

async function open(page: Page, path: string, o: { views?: Record<string, unknown>; deviceAt?: number; serviceAt?: number } = {}) {
  await page.clock.install({ time: o.deviceAt ?? AS_OF });
  await serve(page, o.views ?? { network: NETWORK }, o.serviceAt ?? AS_OF);
  await page.goto(path);
  await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
}

const drawn = (page: Page) => page.evaluate(() => (window as unknown as W).__caltripTrains());
async function marks(page: Page, n = 1) {
  await expect.poll(async () => (await drawn(page)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(n);
  return drawn(page);
}
/** The page's clock, which follows the fake one: moved on by `ms`, every timer and frame on the way run. */
const run = (page: Page, ms: number) => page.clock.runFor(ms);

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("every on system has marks, and a switched-off system has none", async ({ page }) => {
      await open(page, "/map/");
      const all = await marks(page, NETWORK.vehicles.length);
      const by = (sys: string) => all.filter((d) => d.system === sys).length;
      for (const sys of ["caltrain", "bart", "vta", "muni"]) expect(by(sys), sys).toBeGreaterThan(0);
      // Regional rail is off at first: its one train isn't drawn.
      expect(by("rail")).toBe(0);
      // No DOM node per other system's train: only Caltrain's chips are elements.
      expect(await page.locator("button[data-train]").count()).toBe(by("caltrain"));
      expect(await page.locator("[data-vehicle]").count()).toBe(0);
      if (vp.name === "phone") await page.locator('[aria-label="Systems on the map"] button', { hasText: "BART" }).click();
      else await page.getByRole("switch", { name: /^BART/ }).click();
      await run(page, 300);
      expect((await drawn(page)).filter((d) => d.system === "bart")).toHaveLength(0);
      expect((await drawn(page)).filter((d) => d.system === "muni").length).toBeGreaterThan(0);
    });

    test("each system's row says where its places come from", async ({ page }) => {
      await open(page, "/map/");
      await marks(page);
      await expect(page.getByRole("switch", { name: /^BART/ })).toContainText("42 trains · estimated from BART's stop times");
      await expect(page.getByRole("switch", { name: /^Muni Metro/ })).toContainText("positions from 511");
      await expect(page.getByRole("switch", { name: /^Ferries/ })).toContainText("No live data right now");
    });

    test.describe("with motion", () => {
      test.use({ reducedMotion: "no-preference" });

      test("marks move between reports without a new report, and wait at their next stop", async ({ page }) => {
        await open(page, "/map/");
        const a = new Map((await marks(page, 50)).map((d) => [d.id, d]));
        // Zoomed out to the Bay a mark is redrawn once it has moved two pixels, up to MAX_FRAME_MS (10 s) apart.
        await run(page, 11_000);
        const b = new Map((await drawn(page)).map((d) => [d.id, d]));
        const moving = NETWORK.vehicles.find((v) => !v.standing && v.next && Date.parse(v.next.at) > AS_OF + 60_000 && Math.abs(v.next.alongM - v.alongM) > 500 && b.has(v.id))!;
        expect(moving, "a moving train in the fixture").toBeTruthy();
        expect(Math.abs(b.get(moving.id)!.alongM - a.get(moving.id)!.alongM)).toBeGreaterThan(1);
        const standing = NETWORK.vehicles.find((v) => (v.standing || !v.next) && b.has(v.id));
        if (standing) expect(b.get(standing.id)!.alongM).toBe(a.get(standing.id)!.alongM);
        // Never past its next stop on its own.
        for (const v of NETWORK.vehicles) {
          const d = b.get(v.id);
          if (!d || !v.next) continue;
          const ahead = v.next.alongM >= v.alongM;
          expect(ahead ? d.alongM <= v.next.alongM + 0.5 : d.alongM >= v.next.alongM - 0.5, v.id).toBe(true);
        }
      });

      test("a device clock five minutes fast draws the same picture", async ({ browser }) => {
        const take = async (deviceAt: number) => {
          const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: "no-preference" });
          const page = await ctx.newPage();
          await open(page, "/map/", { deviceAt, serviceAt: AS_OF });
          await marks(page, 50);
          // The same moment on the service's clock in both runs: 20 s after the fixture.
          await page.clock.pauseAt(deviceAt + 20_000);
          await run(page, 200);
          const out = new Map((await drawn(page)).map((d) => [d.id, d.alongM]));
          await ctx.close();
          return out;
        };
        const onTime = await take(AS_OF);
        const fast = await take(AS_OF + 5 * 60_000);
        let compared = 0;
        for (const [id, m] of onTime) {
          if (!fast.has(id)) continue;
          expect(Math.abs(fast.get(id)! - m), id).toBeLessThan(50);
          compared++;
        }
        expect(compared).toBeGreaterThan(50);
      });

      test("tapping another system's train picks it: the address, one line in the sheet, a close button", async ({ page }) => {
        await open(page, "/map/");
        await marks(page, 50);
        // The whole ring on a phone has no BART or VTA train 30 px clear of the rest: centre, close in, on the one with
        // the most room round it.
        await page.evaluate(() => {
          const w = window as unknown as W & { __caltripMap: { jumpTo(o: object): void } };
          const all = w.__caltripTrains();
          const room = (d: Drawn) => Math.min(...all.filter((o) => o.id !== d.id).map((o) => Math.hypot(o.at[0] - d.at[0], o.at[1] - d.at[1])));
          const best = all.filter((d) => d.system === "bart" || d.system === "vta").sort((a, b) => room(b) - room(a))[0];
          w.__caltripMap.jumpTo({ center: best.at, zoom: 12 });
        });
        await run(page, 300);
        const target = await page.evaluate(() => {
          const w = window as unknown as W;
          const box = w.__caltripMap.getContainer().getBoundingClientRect();
          for (const d of w.__caltripTrains()) {
            if (d.system !== "bart" && d.system !== "vta") continue;
            const p = w.__caltripMap.project(d.at);
            const x = box.left + p.x, y = box.top + p.y;
            const top = document.elementFromPoint(x, y);
            if (top?.tagName !== "CANVAS") continue;
            // Clear of every other mark and every Caltrain station, so the tap is this train's alone.
            const near = w.__caltripTrains().some((o) => o.id !== d.id && Math.hypot(w.__caltripMap.project(o.at).x - p.x, w.__caltripMap.project(o.at).y - p.y) < 30);
            if (!near) return { id: d.id, x, y };
          }
          return null;
        });
        expect(target, "a BART or VTA train clear of the rest").not.toBeNull();
        await page.mouse.click(target!.x, target!.y);
        await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe(target!.id);
        const card = page.locator('section[aria-label="The train you picked"]');
        await expect(card).toBeVisible();
        await expect(card.locator("[data-said]")).toHaveCount(1);
        await expect(card.locator("a")).toHaveCount(0);
        await expect(card.getByRole("button", { name: "Stop following this train" })).toHaveCount(1);
        // It pulses: the picked layer's ring grows and fades, the one thing that loops.
        await expect.poll(async () => JSON.stringify((await drawn(page)).filter((d) => d.picked).map((d) => d.id))).toBe(JSON.stringify([target!.id]));
        const r1 = await page.evaluate(() => (window as unknown as W).__caltripMap.getPaintProperty("vehicle-picked", "circle-radius"));
        await run(page, 400);
        const r2 = await page.evaluate(() => (window as unknown as W).__caltripMap.getPaintProperty("vehicle-picked", "circle-radius"));
        expect(r1).not.toEqual(r2);
        await card.getByRole("button", { name: "Stop following this train" }).click();
        await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBeNull();
      });

      test("a Caltrain chip rides its dot", async ({ page }) => {
        await open(page, "/map/");
        await marks(page, 50);
        await run(page, 500);
        const gaps = await page.evaluate(() => {
          const w = window as unknown as W;
          const box = w.__caltripMap.getContainer().getBoundingClientRect();
          const out: number[] = [];
          for (const d of w.__caltripTrains()) {
            if (d.system !== "caltrain") continue;
            const el = document.querySelector<HTMLElement>(`button[data-train="${d.id}"]`);
            if (!el || getComputedStyle(el).visibility === "hidden") continue;
            const dot = el.querySelector('[class*="_trainDot_"]')!.getBoundingClientRect();
            const p = w.__caltripMap.project(d.at);
            out.push(Math.hypot(dot.left + dot.width / 2 - (box.left + p.x), dot.top + dot.height / 2 - (box.top + p.y)));
          }
          return out;
        });
        expect(gaps.length).toBeGreaterThan(0);
        for (const g of gaps) expect(g).toBeLessThan(14);
      });
    });

    test("under reduced motion marks hold still between reports and nothing pulses", async ({ page }) => {
      await open(page, "/map/?train=" + encodeURIComponent(NETWORK.vehicles.find((v) => v.system === "bart")!.id));
      const a = new Map((await marks(page, 50)).map((d) => [d.id, d.alongM]));
      const r1 = await page.evaluate(() => (window as unknown as W).__caltripMap.getPaintProperty("vehicle-picked", "circle-radius"));
      await run(page, 3000);
      const b = await drawn(page);
      for (const d of b) if (a.has(d.id)) expect(d.alongM, d.id).toBe(a.get(d.id));
      const r2 = await page.evaluate(() => (window as unknown as W).__caltripMap.getPaintProperty("vehicle-picked", "circle-radius"));
      expect(r2).toEqual(r1);
      expect(await page.evaluate(() => (window as unknown as W).__caltripMap.queryRenderedFeatures({ layers: ["vehicle-rings"] }).length)).toBe(0);
      await expect(page.locator('section[aria-label="The train you picked"] h3')).toHaveText(/^Following a BART train$/);
    });

    test("the Area sheet at Millbrae lists BART's next departures with their source", async ({ page }) => {
      await open(page, "/map/millbrae/", { views: { network: NETWORK, "connections/millbrae": CONNECTIONS_MILLBRAE } });
      const bart = page.locator('section[aria-label="BART departures"]');
      await expect(bart.locator("h4")).toHaveText("BART · Millbrae");
      await expect(bart.locator("[data-conn-row]")).toHaveCount(CONNECTIONS_MILLBRAE.systems[0].departures.length);
      await expect(bart.locator("[data-conn-row]").first()).toContainText("Red");
      await expect(bart.locator("[data-conn-row]").first()).toContainText(/in \d+ min/);
      await expect(bart.locator("[data-conn-source]")).toHaveText("Estimated from BART's stop times");
    });

    test("with the network topic missing, Caltrain still draws from vehicles", async ({ page }) => {
      const caltrain = NETWORK.vehicles.filter((v) => v.system === "caltrain" && v.prev && v.next);
      const vehicles = {
        asOf: NETWORK.asOf, stale: false, source: "511",
        vehicles: caltrain.map((v) => ({ train: v.id, lat: 0, lon: 0, between: [v.prev!.station, v.next!.station], fraction: 0.5, asOf: v.asOf, provenance: "live" })),
      };
      await open(page, "/map/", { views: { network: null, vehicles } });
      for (const v of caltrain) await expect(page.locator(`button[data-train="${v.id}"]`)).toBeAttached();
      await expect.poll(() => page.locator("button[data-train]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== "hidden").length)).toBeGreaterThan(0);
      expect((await drawn(page)).length).toBe(0);
      await expect(page.getByRole("switch", { name: /^BART/ })).toContainText("No live data right now");
    });

    test("200 marks on the map: no control covered, and the map stays quick", async ({ page }) => {
      const busy: NetworkView = withMarks(200);
      await open(page, "/map/", { views: { network: busy } });
      await marks(page, 150);
      for (const sel of ['button[aria-label="Zoom in"]', 'button[aria-label="Show where I am"]', 'nav[aria-label="Map views"] a', 'a[aria-label="Caltrip home"]']) {
        const all = page.locator(sel);
        for (let i = 0; i < (await all.count()); i++) if (await all.nth(i).isVisible()) await all.nth(i).click({ trial: true, timeout: 3_000 });
      }
    });
  });
}

// Accessibility (WCAG 2.2 A/AA) and screenshots with marks drawn, in both themes and at both sizes. Set
// SHOTS=<dir> to keep the screenshots (docs/handoff/trains-that-move/ for the PR).
for (const vp of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    for (const path of ["/map/", "/map/millbrae/"]) {
      test(`axe, Archivo and a screenshot with marks: ${path} ${vp.width} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme });
        await open(page, path, { views: { network: NETWORK, "connections/millbrae": CONNECTIONS_MILLBRAE } });
        await marks(page, 50);
        if (path === "/map/millbrae/") await expect(page.locator('section[aria-label="BART departures"] [data-conn-row]').first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await run(page, 1000);
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        const { default: AxeBuilder } = await import("@axe-core/playwright");
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${path.replace(/^\/|\/$/g, "").replace(/\//g, "-")}-${vp.width}-${theme}.png` });
      });
    }
  }
}
