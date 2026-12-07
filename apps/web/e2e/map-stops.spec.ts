// Stops that read at every zoom (WP22): every system's stations drawn and named by rank as the zoom grows
// (baymap/labels.ts › SHOW_FROM), the one system on drawn on its own lines by its stop spacing and listed in the pane, no two names overlapping, and axe with
// screenshots at zoom 9, 11 and 13. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
// STOPS_SHOTS=<dir> keeps the screenshots (docs/handoff/stops-by-rank).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

type LngLat = [number, number];
type Station = { id: string; system: string; name: string; at: LngLat; rank: 0 | 1 | 2; on: [number, number][]; twin?: number };
type Line = { id: string; system: string; name: string; stops: number[] };
type Feature = { properties: Record<string, unknown>; geometry: { coordinates: LngLat }; layer: { id: string } };
type MapApi = {
  jumpTo(o: object): void; getZoom(): number; loaded(): boolean; once(e: string, f: () => void): void; triggerRepaint(): void;
  project(p: LngLat): { x: number; y: number }; getCanvas(): HTMLCanvasElement; queryRenderedFeatures(o?: object): Feature[];
  style: { placement: { collisionIndex: { grid: { boxKeys: { bucketInstanceId: number; featureIndex: number }[]; bboxes: number[] } }; retainedQueryData: Record<number, { bucketIndex: number; featureIndex: { bucketLayerIDs: string[][] } }> } };
  _fadeDuration: number;
};
type W = Window & { __caltripMap: MapApi };

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;
const shell = '[class*="_shell_"]';
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const SHOTS = process.env.STOPS_SHOTS;
const NAME_LAYERS = ["station-names", "system-stop-names"];
const ALL_ON = { caltrain: true, bart: true, vta: true, muni: true, ferry: true, rail: true };
const ONLY_BART = { caltrain: false, bart: true, vta: false, muni: false, ferry: false, rail: false };
const ONLY_MUNI = { ...ONLY_BART, bart: false, muni: true };

async function open(page: Page, systems?: Record<string, boolean>) {
  if (systems) await page.addInitScript((s) => localStorage.setItem("caltrip.mapSystems", s), JSON.stringify(systems));
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  await page.goto("/map/");
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await settle(page);
}

/** Until the map has drawn everything it was given: the stations pushed for this zoom included. */
async function settle(page: Page) {
  await page.waitForFunction(() => (window as unknown as W).__caltripMap.loaded(), null, { timeout: 15_000 });
  await page.evaluate(() => new Promise<void>((done) => {
    const m = (window as unknown as W).__caltripMap;
    m.once("idle", () => done());
    m.triggerRepaint();
  }));
}

/** The camera somewhere, north up, without a gesture (so nothing snaps), and drawn. */
async function jump(page: Page, center: LngLat | null, zoom: number) {
  await page.evaluate(([c, z]) => (window as unknown as W).__caltripMap.jumpTo({ ...(c ? { center: c } : {}), zoom: z, bearing: 0 }), [center, zoom] as const);
  await settle(page);
}

const network = (page: Page) => page.evaluate(async () => (await (await fetch("/map/network.json")).json()) as { stations: Station[]; lines: Line[]; spacing: Record<string, number> });

/**
 * Stations of `system` well inside the canvas (8px in from every edge): those the layer drew, and those the network
 * file has at the ranks given; each as `id:rank`.
 */
async function inView(page: Page, layer: string, system: string, ranks: number[]) {
  const stations = (await network(page)).stations.filter((s) => s.system === system);
  return page.evaluate(([layer, system, ranks, stations]) => {
    const m = (window as unknown as W).__caltripMap;
    const { width, height } = m.getCanvas().getBoundingClientRect();
    const inside = (p: LngLat) => {
      const q = m.project(p);
      return q.x >= 8 && q.x <= width - 8 && q.y >= 8 && q.y <= height - 8;
    };
    // By the station's own place, whatever the layer draws it as (a symbol, or with one system on a dot on each of its lines).
    const at = new Map(stations.map((s) => [s.id, s.at]));
    const drawn = [...new Set(m.queryRenderedFeatures({ layers: [layer] }).filter((f) => f.properties.system === system && at.has(String(f.properties.id)) && inside(at.get(String(f.properties.id))!)).map((f) => `${f.properties.id}:${f.properties.rank}`))].sort();
    const expected = stations.filter((s) => ranks.includes(s.rank) && inside(s.at)).map((s) => `${s.id}:${s.rank}`).sort();
    const any = stations.filter((s) => inside(s.at)).map((s) => s.rank);
    return { drawn, expected, ranksInView: [...new Set(any)].sort() };
  }, [layer, system, ranks, stations] as const);
}
const ranksOf = (ids: string[]) => [...new Set(ids.map((x) => Number(x.split(":").pop())))].sort();

/** Every placed station name's box on screen (MapLibre's collision grid: no public API has label boxes), by layer. */
const nameBoxes = (page: Page) => page.evaluate((layers) => {
  const m = (window as unknown as W).__caltripMap;
  const { collisionIndex, retainedQueryData } = m.style.placement;
  const { boxKeys, bboxes } = collisionIndex.grid;
  const out: { layer: string; key: string; box: [number, number, number, number] }[] = [];
  boxKeys.forEach((k, i) => {
    const q = retainedQueryData[k.bucketInstanceId];
    const layer = q?.featureIndex.bucketLayerIDs[q.bucketIndex]?.find((id) => layers.includes(id));
    if (layer) out.push({ layer, key: `${k.bucketInstanceId}/${k.featureIndex}`, box: [bboxes[4 * i], bboxes[4 * i + 1], bboxes[4 * i + 2], bboxes[4 * i + 3]] });
  });
  return out;
}, NAME_LAYERS);

for (const vp of VIEWPORTS) {
  test.describe(`at ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("BART's stops arrive by rank: none at 9, rank 0 at 10, ranks 0 and 1 at 11.5, all at 13; names one step later", async ({ page }) => {
      await open(page);
      const net = await network(page);
      const at = (name: string) => net.stations.find((s) => s.system === "bart" && s.name.startsWith(name))!.at;
      // Between MacArthur (0), Ashby (1) and Rockridge (2): every rank is in view at every zoom, on a phone too.
      const OAKLAND_NORTH: LngLat = [-122.262, 37.837];
      for (const [zoom, ranks] of [[9, []], [10, [0]], [11.5, [0, 1]], [13, [0, 1, 2]]] as const) {
        await jump(page, OAKLAND_NORTH, zoom);
        const { drawn, expected, ranksInView } = await inView(page, "system-stops", "bart", [...ranks]);
        expect(ranksInView, `every rank in view at ${zoom}`).toEqual([0, 1, 2]);
        expect(drawn, `BART stops drawn at ${zoom}`).toEqual(expected);
        expect(ranksOf(drawn)).toEqual([...ranks]);
      }
      // Names collide, so not every one allowed is drawn: none of a rank not yet allowed, and the one just allowed is.
      for (const [zoom, ranks, center] of [[10, [], OAKLAND_NORTH], [11, [0], OAKLAND_NORTH], [12.5, [0, 1], at("Ashby")], [14, [0, 1, 2], at("Rockridge")]] as const) {
        await jump(page, center, zoom);
        const { drawn } = await inView(page, "system-stop-names", "bart", [...ranks]);
        const got = ranksOf(drawn);
        expect(got.every((r) => (ranks as readonly number[]).includes(r)), `BART names at ${zoom}: ${drawn.join(", ")}`).toBe(true);
        if (ranks.length) expect(got, `a rank ${ranks.at(-1)} BART name at ${zoom}`).toContain(ranks.at(-1));
        else expect(drawn).toEqual([]);
      }
    });

    test("with only BART on, its stations are drawn on their lines by how far apart its stops are", async ({ page }) => {
      await open(page, ONLY_BART);
      const zoom = await page.evaluate(() => (window as unknown as W).__caltripMap.getZoom());
      // BART's stops are about 2.9 km apart: rank 1 from zoom 9 (24 px), rank 2 from 9.7 (40 px); labels.ts › soloRow.
      const ranks = zoom >= 9.7 ? [0, 1, 2] : zoom >= 9 ? [0, 1] : [0];
      const { drawn, expected } = await inView(page, "solo-stops", "bart", ranks);
      expect(expected.length).toBeGreaterThan(10);
      expect(drawn).toEqual(expected);
      expect(ranksOf(drawn)).toEqual(ranks);
      // Each is a dot on its lines, not the system's stop image.
      expect(await page.evaluate(() => (window as unknown as W).__caltripMap.queryRenderedFeatures({ layers: ["system-stops"] }).length)).toBe(0);
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: join(SHOTS, `bart-alone-${vp.width}.png`) });
      }
    });

    test("with only Muni on, it opens on its places to change and fills in as the zoom grows, a stop's two platforms one mark", async ({ page }) => {
      await open(page, ONLY_MUNI);
      const net = await network(page);
      const muni = net.stations.filter((s) => s.system === "muni");
      const twins = new Set(muni.filter((s) => s.twin !== undefined).map((s) => s.id));
      expect(twins.size).toBeGreaterThan(20);
      // About 430 m between Muni's stops: rank 1 from 11.8, rank 2 from 12.5.
      const MARKET: LngLat = [-122.42, 37.765];
      for (const [zoom, ranks] of [[11, [0]], [12, [0, 1]], [13, [0, 1, 2]]] as const) {
        await jump(page, MARKET, zoom);
        const { drawn, expected } = await inView(page, "solo-stops", "muni", [...ranks]);
        // Every station the stop lists name at these ranks, and no platform that is another's twin.
        const kept = expected.filter((x) => !twins.has(x.slice(0, x.lastIndexOf(":"))));
        const untraced = new Set(muni.filter((s) => !s.on.length).map((s) => s.id));
        expect(drawn, `Muni at ${zoom}`).toEqual(kept.filter((x) => !untraced.has(x.slice(0, x.lastIndexOf(":")))));
        expect(ranksOf(drawn)).toEqual([...ranks]);
      }
    });

    test("with only Muni on, a stop's mark sits on its own line as the line is drawn, not on the middle of them all", async ({ page }) => {
      await open(page, ONLY_MUNI);
      const net = await network(page);
      // A stop only the T calls at, on Third Street: the T is drawn places away from the middle of Muni's six lines.
      const t = net.lines.findIndex((l) => l.id === "muni:t");
      const stop = net.stations.find((s) => s.system === "muni" && s.name === "Third Street & Marin St" && s.on.length === 1 && s.on[0][0] === t)!;
      expect(stop).toBeTruthy();
      for (const zoom of [13, 14.5]) {
        await jump(page, stop.at, zoom);
        const found = await page.evaluate(([id, at]) => {
          const m = (window as unknown as W).__caltripMap;
          const c = m.project(at as LngLat);
          // Every pixel near the stop where its dot is drawn, and their middle.
          const hits: [number, number][] = [];
          for (let dx = -24; dx <= 24; dx++) for (let dy = -24; dy <= 24; dy++) {
            if (m.queryRenderedFeatures([c.x + dx, c.y + dy] as never, { layers: ["solo-stops"] } as never).some((f) => f.properties.id === id)) hits.push([dx, dy]);
          }
          if (!hits.length) return null;
          const mid = [hits.reduce((n, h) => n + h[0], 0) / hits.length, hits.reduce((n, h) => n + h[1], 0) / hits.length];
          const under = (layer: string) => m.queryRenderedFeatures([c.x + mid[0], c.y + mid[1]] as never, { layers: [layer] } as never).map((f) => String(f.properties.id));
          return { off: Math.hypot(mid[0], mid[1]), lines: under("system-lines"), size: hits.length };
        }, [stop.id, stop.at] as const);
        expect(found, `the dot at ${zoom}`).not.toBeNull();
        // Under the middle of the dot is the T as drawn, and that is well off the stop's own point.
        expect(found!.lines).toContain("muni:t");
        expect(found!.off).toBeGreaterThan(5);
        // A dot, not a streak along the line: about 7.5 px across at any zoom.
        expect(found!.size).toBeLessThan(90);
      }
    });

    test("with only Muni on, the pane lists its stations by line and a station chosen there comes to the middle of the map", async ({ page }) => {
      test.skip(vp.name === "phone", "the pane is a sheet over the map on a phone: the list is the same markup");
      await open(page, ONLY_MUNI);
      const net = await network(page);
      const list = page.locator("[data-system-stations='muni']");
      await expect(list.getByRole("heading")).toHaveText("Muni Metro stations");
      await expect(list.locator("details")).toHaveCount(net.lines.filter((l) => l.system === "muni").length);
      const t = net.lines.find((l) => l.id === "muni:t")!;
      const last = net.stations[t.stops.at(-1)!];
      await list.locator("summary", { hasText: `${t.stops.length} stops` }).filter({ hasText: /^T/ }).click();
      await list.getByRole("button", { name: new RegExp(`^${last.name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`) }).last().click();
      await settle(page);
      const where = await page.evaluate((at) => {
        const m = (window as unknown as W & { __caltripMap: { getPadding(): { left: number; right: number; top: number; bottom: number } } }).__caltripMap;
        const p = m.project(at), { width, height } = m.getCanvas().getBoundingClientRect(), pad = m.getPadding();
        return { dx: p.x - (pad.left + (width - pad.left - pad.right) / 2), dy: p.y - (pad.top + (height - pad.top - pad.bottom) / 2), zoom: m.getZoom(), snapped: document.querySelector<HTMLElement>("[data-snapped]")?.dataset.snapped };
      }, last.at);
      expect(Math.hypot(where.dx, where.dy)).toBeLessThan(3);
      expect(where.zoom).toBeGreaterThanOrEqual(14);
      // Bayshore & Sunnydale is beside Caltrain's Bayshore: the map shows the stop, it doesn't settle on the station.
      expect(where.snapped).toBe("");
      // With the other systems back on, the list goes.
      await page.getByRole("button", { name: "Show the usual systems" }).click();
      await expect(page.locator("[data-system-stations]")).toHaveCount(0);
    });

    for (const [label, systems] of [["the default systems", undefined], ["every system", ALL_ON]] as const) {
      test(`no two station names overlap at any whole zoom from 8 to 15, with ${label}`, async ({ page }) => {
        await open(page, systems);
        let names = 0;
        for (let zoom = 8; zoom <= 15; zoom++) {
          await jump(page, null, zoom);
          const boxes = await nameBoxes(page);
          names += boxes.length;
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const [a, b] = [boxes[i].box, boxes[j].box];
              const overlap = boxes[i].key !== boxes[j].key && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
              expect(overlap, `zoom ${zoom}: ${boxes[i].layer} ${a.map(Math.round)} over ${boxes[j].layer} ${b.map(Math.round)}`).toBe(false);
            }
          }
        }
        expect(names, "names were drawn").toBeGreaterThan(20);
      });
    }

    for (const theme of ["light", "dark"] as const) {
      test(`axe finds nothing, Archivo is loaded, and zoom 9, 11 and 13 are drawn (${theme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await open(page);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
        // Oakland, where four systems meet: marks and names fill in round the places to change.
        for (const zoom of [9, 11, 13]) {
          await jump(page, [-122.2712, 37.8044], zoom);
          const stops = await page.evaluate(() => (window as unknown as W).__caltripMap.queryRenderedFeatures({ layers: ["system-stops", "stations"] }).length);
          expect(stops, `marks at ${zoom}`).toBeGreaterThan(0);
          if (SHOTS) {
            mkdirSync(SHOTS, { recursive: true });
            await page.screenshot({ path: join(SHOTS, `oakland-z${zoom}-${vp.width}-${theme}.png`) });
          }
        }
      });

      test(`axe finds nothing with only Muni on and a line's stations open (${theme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await open(page, ONLY_MUNI);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true });
          await page.screenshot({ path: join(SHOTS, `muni-alone-${vp.width}-${theme}.png`) });
        }
        // On a phone the list is in the sheet: open it to read it.
        if (vp.name === "phone") await page.evaluate(() => document.querySelector<HTMLDetailsElement>("[data-system-stations] details")!.open = true);
        else await page.locator("[data-system-stations] summary").first().click();
        await page.locator("[data-system-stations]").scrollIntoViewIfNeeded();
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `muni-stations-${vp.width}-${theme}.png`) });
        // A step in, every stop is there, each on its own line.
        await jump(page, [-122.42, 37.765], 13);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `muni-z13-${vp.width}-${theme}.png`) });
      });
    }
  });
}

test.describe("arriving", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a mark or name fades in over the Roll (180 ms); under reduced motion it is simply there", async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => (window as unknown as W).__caltripMap._fadeDuration)).toBe(0);
  });
  test.describe("with motion", () => {
    test.use({ reducedMotion: "no-preference" });
    test("symbols fade in over 180 ms", async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => (window as unknown as W).__caltripMap._fadeDuration)).toBe(180);
    });
  });
});
