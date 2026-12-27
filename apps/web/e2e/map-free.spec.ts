// The free map (WP17, WP21): pan, zoom and turn, never tilt; the compass; the keyboard; the snap to a station; Bay as
// the ring of the Bay; the system switches and their memory; picking a train; and the map without WebGL or without
// script. Each test reads the map root's data-* (band, shortcut, zoom, bearing, snapped) or window.__caltripMap, which
// a PUBLIC_E2E=1 build sets. The clock is a weekday evening (EVENING), so a run at night still has trains on the line.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

type LngLat = [number, number];
const corridor = JSON.parse(readFileSync(new URL("../src/map/data/corridor.json", import.meta.url), "utf8")) as { stations: { id: string; at: LngLat }[] };
const at = (id: string) => corridor.stations.find((s) => s.id === id)!.at;
// BART stations, from the network file.
const OAKLAND: LngLat = [-122.27205, 37.80295], HAYWARD: LngLat = [-122.08696, 37.6697];
const ANTIOCH: LngLat = [-121.78035, 37.99537], RICHMOND: LngLat = [-122.35314, 37.93684];
const shell = '[class*="_shell_"]';
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

type MapApi = {
  getCenter(): { lng: number; lat: number }; getZoom(): number; getBearing(): number; getPitch(): number; getMaxPitch(): number;
  setPitch(p: number): void; setBearing(b: number): void; jumpTo(o: object): void; project(p: LngLat): { x: number; y: number };
  getSource(id: string): { serialize(): { data: { features: { properties: Record<string, unknown> }[] } } };
};
const api = (page: Page) => page.evaluateHandle(() => (window as unknown as { __caltripMap: MapApi }).__caltripMap);

async function open(page: Page, path = "/map/") {
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  await page.goto(path);
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await page.waitForSelector('button[aria-label^="North,"]');
}
const data = (page: Page, key: string) => page.locator(shell).getAttribute(`data-${key}`);
const center = (page: Page) => page.evaluate(() => (window as unknown as { __caltripMap: MapApi }).__caltripMap.getCenter());
const lines = (page: Page) => page.evaluate(() => (window as unknown as { __caltripMap: MapApi }).__caltripMap.getSource("lines").serialize().data.features.map((f) => f.properties));
/** A gesture on the map: drag from the middle of the map area, with a key held if given. */
async function drag(page: Page, dx: number, dy: number, key?: "Control") {
  const x = 500, y = 450;
  await page.mouse.move(x, y);
  if (key) await page.keyboard.down(key);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

test.describe("on a wide screen", () => {
  test.use({ viewport: DESK });

  test("dragging pans and deselects the shortcut", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    const before = await center(page);
    await drag(page, -200, -120);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "");
    const after = await center(page);
    expect(Math.abs(after.lng - before.lng) + Math.abs(after.lat - before.lat)).toBeGreaterThan(0.05);
  });

  test("the wheel and the zoom buttons zoom; zoom stays within 8 and 15", async ({ page }) => {
    await open(page);
    const z0 = Number(await data(page, "zoom"));
    await page.mouse.move(500, 450);
    await page.mouse.wheel(0, -600);
    await expect.poll(async () => Number(await data(page, "zoom"))).toBeGreaterThan(z0);
    for (let i = 0; i < 9; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(async () => Number(await data(page, "zoom"))).toBe(15);
    for (let i = 0; i < 10; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    await expect.poll(async () => Number(await data(page, "zoom"))).toBeGreaterThanOrEqual(8);
    expect(Number(await data(page, "zoom"))).toBeLessThan(9);
  });

  test("the map turns but never tilts", async ({ page }) => {
    await open(page);
    await drag(page, 160, 0, "Control");
    await expect.poll(async () => Number(await data(page, "bearing"))).not.toBe(0);
    await drag(page, 0, -200, "Control");
    const pitch = await page.evaluate(() => {
      const m = (window as unknown as { __caltripMap: MapApi }).__caltripMap;
      m.setPitch(45);
      return [m.getPitch(), m.getMaxPitch()];
    });
    expect(pitch).toEqual([0, 0]);
  });

  test("the compass returns to the starting bearing: north-up", async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as unknown as { __caltripMap: MapApi }).__caltripMap.setBearing(35));
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "35");
    await page.locator('button[aria-label^="North,"]').click();
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "0");
  });

  test("arrow keys move the focused map; plus zooms", async ({ page }) => {
    await open(page);
    const canvas = page.locator("canvas.maplibregl-canvas");
    await expect(canvas).toHaveAttribute("aria-label", /Arrow keys move it/);
    await canvas.focus();
    const before = await center(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await center(page)).lng).toBeGreaterThan(before.lng);
    const z0 = Number(await data(page, "zoom"));
    await page.keyboard.press("+");
    await expect.poll(async () => Number(await data(page, "zoom"))).toBeGreaterThan(z0);
  });

  test("zooming in on Palo Alto snaps to it", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const pa = at("palo-alto");
    await page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo({ center: [c[0] + 0.004, c[1]], zoom: 11.7 }), pa);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto");
    await expect(page).toHaveURL(/\/map\/palo-alto\/$/);
    await expect(page.locator('section[class*="_sheet_"] h2').first()).toHaveText("Palo Alto");
    await expect(page).toHaveTitle("Palo Alto · Live map · Caltrip");
    // Settled on it: its Area framing, centred on the station.
    await expect.poll(async () => Math.abs((await center(page)).lng - pa[0])).toBeLessThan(0.0005);
  });

  test("zooming back out releases the snap", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/palo-alto/");
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "");
    await expect(page).toHaveURL(/\/map\/$/);
    await expect(page).toHaveTitle("Live map · Caltrip");
  });

  test("Bay is the ring of the Bay: Oakland and Hayward in frame, Gilroy, Antioch and Richmond not", async ({ page }) => {
    await open(page);
    const onMap = (p: LngLat) => page.evaluate((g) => {
      const q = (window as unknown as { __caltripMap: MapApi }).__caltripMap.project(g);
      // The map area: left of the sheet, anywhere top to bottom.
      return q.x >= 0 && q.x <= innerWidth - 400 && q.y >= 0 && q.y <= innerHeight;
    }, p);
    for (const p of [at("san-francisco"), at("san-jose-diridon"), OAKLAND, HAYWARD]) expect(await onMap(p)).toBe(true);
    for (const p of [at("gilroy"), ANTIOCH, RICHMOND]) expect(await onMap(p)).toBe(false);
    await expect(page.getByRole("navigation", { name: "Map views" }).getByRole("link")).toHaveText(["Lines", "Bay", "Area", "Station"]);
  });

  test("at Bay, switching a system re-frames; once the map is dragged, switches leave it alone", async ({ page }) => {
    await open(page);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    const z0 = Number(await data(page, "zoom"));
    // Caltrain alone: San Francisco to San Jose, closer in than with the East Bay.
    for (const name of [/^BART/, /^VTA light rail/, /^Muni Metro/]) await page.getByRole("switch", { name }).click();
    await expect.poll(async () => Number(await data(page, "zoom"))).toBeGreaterThan(z0 + 0.1);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    await drag(page, -150, -80);
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "");
    const moved = await center(page);
    await page.getByRole("switch", { name: /^BART/ }).click();
    await page.waitForTimeout(800);
    const after = await center(page);
    expect(Math.abs(after.lng - moved.lng) + Math.abs(after.lat - moved.lat)).toBeLessThan(1e-6);
    // Bay again: the ring for what is on now.
    await page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Bay" }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    await expect(page).toHaveURL(/\/map\/$/);
  });

  test("the retired /map/#line opens Bay, and the address stops saying #line", async ({ page }) => {
    await open(page, "/map/#line");
    await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "bay");
    await expect(page).toHaveURL(/\/map\/$/);
  });

  test("the Station view hides the trains drawn on the map, and the map has them again after", async ({ page }) => {
    await open(page);
    await expect(page.locator("button[data-train]").first()).toBeAttached();
    await page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Station" }).click();
    await expect(page).toHaveURL(/\/platforms\/$/);
    await expect(page.locator("button[data-train]")).toHaveCount(0);
    await page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Bay" }).click();
    await expect(page.locator("button[data-train]").first()).toBeAttached();
    await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(1);
  });

  test("ferries are off at first; switching them on draws them and survives a reload", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const ferries = page.getByRole("switch", { name: /^Ferries/ });
    await expect(ferries).toHaveAttribute("aria-checked", "false");
    expect((await lines(page)).some((p) => p.system === "ferry")).toBe(false);
    await ferries.click();
    await expect(ferries).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await lines(page)).some((p) => p.system === "ferry")).toBe(true);
    await page.reload();
    await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
    await expect(page.getByRole("switch", { name: /^Ferries/ })).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await lines(page)).some((p) => p.system === "ferry")).toBe(true);
    // Kept on the device, never in the address.
    expect(new URL(page.url()).search).toBe("");
    expect(await page.evaluate(() => localStorage.getItem("caltrip.mapSystems"))).toContain('"ferry":true');
  });

  test("with only BART on, its lines take their own colours, which its key names", async ({ page }) => {
    await open(page);
    for (const name of [/^Caltrain/, /^VTA light rail/, /^Muni Metro/]) await page.getByRole("switch", { name }).click();
    // BART's card, opened: its line chips name its lines (WP32), in the network file's order; the Key under the cards
    // (the owner's review, 2026-12-15) says they are in their own colours.
    await page.locator("[data-system-card='bart'] button[aria-expanded]").click();
    const key = page.getByRole("group", { name: "Key", exact: true });
    await expect(page.getByRole("group", { name: "BART lines on the map" }).getByRole("button")).toHaveText(["Blue", "Green", "Grey", "Orange", "Red", "Yellow"]);
    await expect(key).toContainText("Each in its own colour now: BART is the only system on.");
    await expect.poll(async () => (await lines(page)).every((p) => p.system === "bart" && p.solo === true && /^#[0-9a-f]{6}$/.test(String(p.color)))).toBe(true);
    // A second system on: one colour per system again.
    await page.getByRole("switch", { name: /^VTA light rail/ }).click();
    await expect.poll(async () => (await lines(page)).every((p) => p.solo === false && p.color === "")).toBe(true);
  });

  test("picking a train from the list marks it, shows its card and puts it in the address", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const first = page.locator("[data-trains] button").first();
    const number = (await first.locator("[data-said]").textContent())!.match(/ (\d+),/)![1];
    await first.click();
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: `Ride the ${number}` })).toHaveAttribute("href", `/ride/${number}`);
    // Its card's close mark: a cross, named for a screen reader (the owner's review, 2026-12-15).
    await expect(page.getByRole("button", { name: `Stop following train ${number}` })).toBeVisible();
    await expect(page.getByRole("button", { name: `Stop following train ${number}` })).toHaveText("");
    await expect(page).toHaveURL(new RegExp(`\\?train=${number}$`));
    // On the map it is the picked train: its badge over it.
    await expect(page.locator(`button[data-train="${number}"]`)).toHaveAttribute("data-picked", "");
    await expect(page.locator("[data-badge]")).toHaveAttribute("data-kind", "commuter-train");
  });

  test("opening /map/?train=<first train> shows that train picked; closing clears the address", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const number = (await page.locator("[data-trains] button [data-said]").first().textContent())!.match(/ (\d+),/)![1];
    await page.goto(`/map/?train=${number}`);
    await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
    await expect(page.locator("[data-trains] button[aria-pressed=true] [data-said]")).toContainText(` ${number},`);
    await page.getByRole("button", { name: `Stop following train ${number}` }).click();
    await expect(page).toHaveURL(/\/map\/$/);
    await expect(page.locator("[data-trains] button[aria-pressed=true]")).toHaveCount(0);
  });

  test("/map/?train=9999 says the train isn't on the line", async ({ page }) => {
    await open(page, "/map/?train=9999");
    await expect(page.getByText("Train 9999 isn’t on the line right now.")).toBeVisible();
    await expect(page.locator("button[data-train][data-picked]")).toHaveCount(0);
    await expect(page.locator("[data-badge]")).toHaveCount(0);
    await page.getByRole("button", { name: "Stop following train 9999" }).click();
    await expect(page).toHaveURL(/\/map\/$/);
  });

  test("?train that isn't a train is ignored", async ({ page }) => {
    await open(page, "/map/?train=%3Cscript%3E");
    await expect(page.getByText(/isn’t on the line right now/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Stop following/ })).toHaveCount(0);
  });

  test("without WebGL the preview and lists stay, with a line saying why", { tag: "@core" }, async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return /webgl/.test(type) ? null : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof get;
    });
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/");
    await expect(page.getByText("The map couldn't load here. The lists below have everything it shows.")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('svg[role="img"]').filter({ visible: true })).toHaveCount(1);
    await expect(page.locator("[data-stations] a")).toHaveCount(30);
    await expect(page.locator("[data-trains] button").first()).toBeVisible();
  });

  test("switching the theme recolours the map and keeps its lines and stations", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await open(page);
    const drawn = () => page.evaluate(() => {
      const m = (window as unknown as { __caltripMap: MapApi & { queryRenderedFeatures(): { layer: { id: string } }[]; getPaintProperty(l: string, p: string): unknown } }).__caltripMap;
      const ids = m.queryRenderedFeatures().map((f) => f.layer.id);
      return { land: m.getPaintProperty("land", "background-color"), stations: ids.filter((i) => i === "stations").length, lines: ids.filter((i) => i === "system-lines").length };
    });
    const light = await drawn();
    expect(light.stations).toBeGreaterThan(10);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(async () => (await drawn()).land).not.toBe(light.land);
    await expect.poll(async () => (await drawn()).stations).toBe(light.stations);
    expect((await drawn()).lines).toBeGreaterThan(0);
  });

  test("locate asks only on a tap", { tag: "@core" }, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __located: number };
      w.__located = 0;
      Object.defineProperty(navigator, "geolocation", {
        value: { getCurrentPosition: (ok: (p: unknown) => void) => { w.__located++; ok({ coords: { latitude: 37.4434, longitude: -122.1645 } }); } },
      });
    });
    await open(page);
    expect(await page.evaluate(() => (window as unknown as { __located: number }).__located)).toBe(0);
    await page.getByRole("button", { name: "Show where I am" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __located: number }).__located)).toBe(1);
    await expect.poll(async () => Number(await data(page, "zoom"))).toBeGreaterThanOrEqual(12.9);
  });
});

test.describe("with motion", () => {
  test.use({ viewport: DESK, reducedMotion: "no-preference" });

  test("two quick zoom taps still settle on the station they end near", async ({ page }) => {
    await open(page);
    const pa = at("palo-alto");
    await page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo({ center: [c[0] + 0.003, c[1]], zoom: 11 }), pa);
    const zoomIn = page.getByRole("button", { name: "Zoom in" });
    await zoomIn.click();
    await zoomIn.click();
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto", { timeout: 10_000 });
    await expect(page).toHaveURL(/\/map\/palo-alto\/$/);
  });

  // The flake behind #229, made deterministic: both taps in one task, so no frame is drawn between them, which is what a
  // busy main thread does to two Playwright clicks. Two taps mean +2 from where the first one was heading, not +1 from
  // the last frame drawn (11 here, which would aim the second ease at 12, under the snap's 12.5).
  test("two taps before a single frame is drawn still mean two steps in", async ({ page }) => {
    await open(page);
    const pa = at("palo-alto");
    await page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo({ center: [c[0] + 0.003, c[1]], zoom: 11 }), pa);
    await expect(page.locator(shell)).toHaveAttribute("data-zoom", "11.0");
    await page.getByRole("button", { name: "Zoom in" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    await expect(page.locator(shell)).toHaveAttribute("data-snapped", "palo-alto", { timeout: 10_000 });
    await expect(page).toHaveURL(/\/map\/palo-alto\/$/);
    expect(Number(await data(page, "zoom"))).toBeGreaterThanOrEqual(13);
  });

  test("a tap the other way turns the ease round from where it was heading", async ({ page }) => {
    await open(page);
    const pa = at("palo-alto");
    await page.evaluate((c) => (window as unknown as { __caltripMap: MapApi }).__caltripMap.jumpTo({ center: [c[0] + 0.003, c[1]], zoom: 11 }), pa);
    await expect(page.locator(shell)).toHaveAttribute("data-zoom", "11.0");
    // In, in, out, all before a frame: 11 → 12 → 13 → 12. Never one step short of the end, never two.
    await page.evaluate(() => {
      const click = (name: string) => (document.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement).click();
      click("Zoom in"); click("Zoom in"); click("Zoom out");
    });
    await expect.poll(async () => Number(await data(page, "zoom")), { timeout: 10_000 }).toBeCloseTo(12, 1);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("opens turned 30° so the Peninsula runs down the screen, and the compass returns there", async ({ page }) => {
    await open(page);
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "-30");
    await page.evaluate(() => (window as unknown as { __caltripMap: MapApi }).__caltripMap.setBearing(10));
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "10");
    await page.locator('button[aria-label^="North,"]').click();
    await expect(page.locator(shell)).toHaveAttribute("data-bearing", "-30");
  });

  test("the Systems button opens the sheet to On the map, where a system is switched off", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await expect(page.getByRole("group", { name: "Systems on the map" })).toHaveCount(0);
    await page.getByRole("button", { name: "Systems", exact: true }).click();
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    // The sheet rises in real time while the page's clock is held: let it land before reading or aiming.
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
    await expect(page.getByRole("heading", { name: "On the map", level: 3 })).toBeFocused();
    await expect(page.getByRole("heading", { name: "On the map", level: 3 })).toBeInViewport();
    const muni = page.getByRole("switch", { name: /^Muni Metro/ });
    await expect(muni).toHaveAttribute("aria-checked", "true");
    await muni.click();
    await expect(muni).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
    await expect.poll(async () => (await lines(page)).some((p) => p.system === "muni")).toBe(false);
  });

  test("zoomed out, trains are dots; the picked train keeps its chip", async ({ page }) => {
    await open(page);
    const marks = page.locator("button[data-train]");
    await expect(marks.first()).toHaveAttribute("data-mode", "dot");
    await page.locator("[data-trains] button").first().evaluate((b: HTMLButtonElement) => b.click());
    await expect(page.locator("button[data-train][data-picked]")).toHaveAttribute("data-mode", "chip");
  });
});

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false, viewport: DESK });

  test("the shortcuts are links and the lists are there", { tag: "@core" }, async ({ page }) => {
    await page.goto("/map/");
    const views = page.getByRole("navigation", { name: "Map views" });
    await expect(views.getByRole("link", { name: "Bay" })).toHaveAttribute("href", "/map/");
    // Four since WP30: Lines goes to its own page.
    await expect(views.getByRole("link")).toHaveCount(4);
    await expect(views.getByRole("link", { name: "Lines" })).toHaveAttribute("href", "/map/lines/");
    await expect(views.getByRole("link", { name: "Area" })).toHaveAttribute("href", /^\/map\/[a-z-]+\/$/);
    await expect(views.getByRole("link", { name: "Station" })).toHaveAttribute("href", /^\/map\/[a-z-]+\/platforms\/$/);
    await expect(page.locator("[data-stations] a")).toHaveCount(30);
    await expect(page.getByRole("region", { name: "Train key, every system" })).toBeVisible();
    // The station key is in the Key under On the map (the owner's review, 2026-12-15); the stations list says so.
    await expect(page.locator("[data-stations]")).toContainText("What each station mark means is in the Key, under On the map.");
    // On the map: no switches without script, and the Key: the usual four systems' marks, Caltrain's first, as plain lists.
    await expect(page.getByRole("heading", { name: "On the map", level: 3 })).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(page.locator("[data-system-card]").filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Caltrain", level: 5 })).toBeVisible();
    await expect(page.getByRole("list", { name: "Caltrain stations" })).toContainText("Change here, to several");
    await expect(page.getByRole("list", { name: "BART stations" })).toContainText("Change for Caltrain at Millbrae");
    const key = page.getByRole("group", { name: "Key", exact: true });
    await expect(key.getByRole("heading", { level: 5 })).toHaveText(["Caltrain", "BART", "VTA light rail", "Muni Metro"]);
    // Without chips, the Key lists each system's lines too.
    await expect(key.getByRole("list", { name: "BART lines" })).toBeVisible();
    await expect(page.locator('svg[role="img"]').filter({ visible: true })).toHaveCount(1);
    await page.goto("/map/palo-alto/");
    await expect(page.locator('section[class*="_sheet_"] h2').first()).toHaveText("Palo Alto");
  });
});
