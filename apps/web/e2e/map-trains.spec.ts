// Every system's trains on the map (WP18, Map M4): marks from the network view on every switched-on system, moving
// between reports by the service's clock, still under reduced motion; any train picked by a tap; Caltrain's chips on
// their dots; the Area sheet's connecting departures; and Caltrain from the vehicles stream when the service has no
// network view. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { expect, test, type Page } from "@playwright/test";
import type { NetworkView } from "@caltrip/data/live/browser";
import BOARDS from "./fixtures/boards-network.json" with { type: "json" };
import { EVENING, LIVE, routeLive } from "./live";
import { AS_OF, CONNECTIONS_MILLBRAE, EVENING_NETWORK, NETWORK, withFerries, withMarks } from "./fixtures/marks";

type Drawn = { id: string; system: string; at: [number, number]; alongM: number; standing: boolean; picked: boolean; source: string };
type W = Window & { __caltripTrains(): Drawn[]; __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement; getPaintProperty(l: string, p: string): unknown; queryRenderedFeatures(o: object): { properties: Record<string, unknown> }[] } };

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;

/**
 * The live service for these tests: /now and /sse for each view, the stream a snapshot and then a heartbeat with the
 * service's clock (`serviceAt` ms, moving on in real time from when this is called, or held there if `held`), and `network: null` answering
 * `not-found`, as a service older than the network view does.
 */
async function serve(page: Page, views: Record<string, unknown>, serviceAt = AS_OF, held = false) {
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
    // Held: the service's clock stays at `serviceAt` whenever the stream is read.
    const clock = new Date(serviceAt + (held ? 0 : Date.now() - started)).toISOString();
    return route.fulfill({
      status: 200,
      headers: { ...headers, "cache-control": "no-cache" },
      contentType: "text/event-stream",
      body: `retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\nevent: heartbeat\ndata: ${JSON.stringify({ now: clock })}\n\n`,
    });
  });
}

async function open(page: Page, path: string, o: { views?: Record<string, unknown>; deviceAt?: number; serviceAt?: number; held?: boolean } = {}) {
  await page.clock.install({ time: o.deviceAt ?? AS_OF });
  // Held: the device's Date.now() stands still (timers and frames still run) and so does the service's clock, so the
  // page's offset from it is exactly serviceAt - deviceAt however late the heartbeat is read (#221).
  if (o.held) await page.clock.setFixedTime(o.deviceAt ?? AS_OF);
  await serve(page, o.views ?? { network: NETWORK }, o.serviceAt ?? AS_OF, o.held);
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

/** Switches systems on or off by their switches in the pane; on a phone, the Systems button opens the sheet to them first. */
async function switchOff(page: Page, phone: boolean, names: string[]) {
  if (phone && !(await page.locator("[data-sheet='half']").count())) {
    await page.locator("button[data-systems-button]").click();
    await expect(page.locator("[data-sheet='half']")).toHaveCount(1);
    // The sheet rises in real time (CSS) while the page's clock is held: let it land before aiming at a switch.
    await expect.poll(() => page.evaluate(() => document.querySelector('section[class*="_sheet_"]')!.getAnimations().length)).toBe(0);
  }
  for (const name of names) await page.getByRole("switch", { name: new RegExp(`^${name}`) }).click();
}
/** A system's card under On the map: its head says its trains and where their places come from. */
const card = (page: Page, id: string) => page.locator(`[data-system-card="${id}"]`);

/**
 * Each mark of `system` on screen against its line as that system alone draws it (its `slot` × 5 px to the right of the
 * line's direction, on the hand the line's `facing` gives): `off`, its
 * distance (px) to that drawn offset line; `signed`, how far right of the centreline it sits by the nearest stretch;
 * and its drawn colour.
 */
async function soloOffsets(page: Page, system: string) {
  return page.evaluate(async (system) => {
    const w = window as unknown as W & { __caltripMap: { queryRenderedFeatures(o: object): { properties: Record<string, unknown> }[] } };
    const net = (await (await fetch("/map/network.json")).json()) as { lines: { id: string; system: string; color: string; slot: number; facing: 1 | -1; shape: [number, number][] }[] };
    const lines = net.lines.filter((l) => l.system === system);
    const colors = new Map(w.__caltripMap.queryRenderedFeatures({ layers: ["vehicle-dots"] }).map((f) => [String(f.properties.id), f.properties.color as string | undefined]));
    const out: { id: string; off: number; signed: number; want: number; color?: string; lineColor: string }[] = [];
    for (const d of w.__caltripTrains()) {
      if (d.system !== system) continue;
      const i = lines.findIndex((l) => l.id === (d as unknown as { line: string }).line);
      if (i < 0) continue;
      const want = lines[i].slot * 5 * lines[i].facing;
      const p = w.__caltripMap.project(d.at);
      let near = Infinity, signed = 0, off = Infinity;
      const pts = lines[i].shape.map((c) => w.__caltripMap.project(c));
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (!len) continue;
        // Right of the direction on screen (y down) is the direction turned a quarter clockwise: (-dy, dx).
        const nx = -dy / len, ny = dx / len;
        const seg = (ox: number) => {
          const ax = a.x + nx * ox, ay = a.y + ny * ox;
          const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (len * len)));
          return { qx: ax + dx * t, qy: ay + dy * t };
        };
        const c = seg(0), dist = Math.hypot(p.x - c.qx, p.y - c.qy);
        if (dist < near) (near = dist), (signed = (p.x - c.qx) * nx + (p.y - c.qy) * ny);
        const o = seg(want);
        off = Math.min(off, Math.hypot(p.x - o.qx, p.y - o.qy));
      }
      out.push({ id: d.id, off, signed, want, color: colors.get(d.id), lineColor: lines[i].color });
    }
    return out;
  }, system);
}

/**
 * The dots of `system` that carry a colour of their own on screen (its parted lines' colours; none on the shared
 * centreline). The colour is read from what is rendered, which follows the controller's state by the GeoJSON worker's
 * round trip and a GL frame, in real time, and `run()` moves only the page's clock: so a read straight after it can
 * still see the last state (#221). Wait for it with `expect.poll` rather than reading once. Positions need no wait:
 * they are the controller's own, as drawn on its last frame.
 */
const colouredDots = async (page: Page, system: string) => (await soloOffsets(page, system)).filter((o) => o.color !== undefined);

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("every on system has marks, and a switched-off system has none", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      await open(page, "/map/");
      const all = await marks(page, NETWORK.vehicles.length);
      const by = (sys: string) => all.filter((d) => d.system === sys).length;
      for (const sys of ["caltrain", "bart", "vta", "muni"]) expect(by(sys), sys).toBeGreaterThan(0);
      // Regional rail is off at first: its one train isn't drawn.
      expect(by("rail")).toBe(0);
      // No DOM node per other system's train: only Caltrain's chips are elements.
      expect(await page.locator("button[data-train]").count()).toBe(by("caltrain"));
      expect(await page.locator("[data-vehicle]").count()).toBe(0);
      await switchOff(page, vp.name === "phone", ["BART"]);
      await run(page, 300);
      expect((await drawn(page)).filter((d) => d.system === "bart")).toHaveLength(0);
      expect((await drawn(page)).filter((d) => d.system === "muni").length).toBeGreaterThan(0);
    });

    test("ferries reported: off at first, on the map once switched on", { tag: vp.width === 1440 ? "@core" : [] }, async ({ page }) => {
      await open(page, "/map/", { views: { network: withFerries() } });
      await marks(page, 50);
      expect((await drawn(page)).filter((d) => d.system === "ferry")).toHaveLength(0);
      await expect(page.getByRole("switch", { name: /^Ferries/ })).toHaveAttribute("aria-checked", "false");
      await switchOff(page, vp.name === "phone", ["Ferries"]);
      await run(page, 300);
      const boats = (await drawn(page)).filter((d) => d.system === "ferry");
      expect(boats.length).toBeGreaterThan(0);
      for (const b of boats) expect(b.line, b.id).toMatch(/^ferry:/);
      await expect(card(page, "ferry")).toContainText("positions from 511");
    });

    test("each system's card says where its places come from", async ({ page }) => {
      await open(page, "/map/");
      await marks(page);
      await expect(card(page, "bart")).toContainText(/6 lines · 42 trains · estimated from BART[’']s stop times/);
      await expect(card(page, "muni")).toContainText("positions from 511");
      // Off, a card counts its routes (WP32, board 27), in place of its operators' names.
      await expect(card(page, "ferry")).toContainText("Off · 12 routes");
    });

    test("with only BART on, every dot lies on its own line, in its line's colour", async ({ page }) => {
      await open(page, "/map/");
      await marks(page, 50);
      await switchOff(page, vp.name === "phone", ["Caltrain", "VTA", "Muni"]);
      await run(page, 1500);
      const offs = await soloOffsets(page, "bart");
      expect(offs.length).toBeGreaterThan(10);
      for (const o of offs) expect(o.off, `${o.id}: ${o.off.toFixed(1)} px from its line drawn at ${o.want} px`).toBeLessThan(1.5);
      await expect.poll(async () => (await colouredDots(page, "bart")).length, { timeout: 15_000 }).toBeGreaterThan(0);
      for (const o of await colouredDots(page, "bart")) expect(o.color, o.id).toBe(o.lineColor);
      // Several on again: back on the shared centreline, in BART's colour.
      await switchOff(page, vp.name === "phone", ["VTA"]);
      await run(page, 1500);
      for (const o of await soloOffsets(page, "bart")) expect(Math.abs(o.signed), o.id).toBeLessThan(1.5);
      await expect.poll(async () => (await colouredDots(page, "bart")).map((o) => o.id), { timeout: 15_000 }).toEqual([]);
    });

    test("with only Regional rail on, its train lies on its own line, in Regional rail's colour", async ({ page }) => {
      // The fixture's one is a Capitol Corridor train. That line publishes no colour (so it takes the system's), and
      // its shape runs the other way round from ACE's where they share track (so its place is on the other hand).
      await open(page, "/map/");
      await marks(page, 50);
      await switchOff(page, vp.name === "phone", ["Caltrain", "BART", "VTA", "Muni", "Regional rail"]);
      await run(page, 1500);
      const offs = await soloOffsets(page, "rail");
      expect(offs.map((o) => [o.id, o.lineColor])).toEqual([["rail:AM:545", ""]]);
      for (const o of offs) expect(o.off, `${o.id}: ${o.off.toFixed(1)} px from its line drawn at ${o.want} px`).toBeLessThan(1.5), expect(o.color, o.id).toBeUndefined();
    });

    test("under reduced motion the dots are on their lines at once, with no frames between", async ({ page }) => {
      await open(page, "/map/");
      await marks(page, 50);
      await switchOff(page, vp.name === "phone", ["Caltrain", "VTA", "Muni"]);
      await run(page, 16);
      for (const o of await soloOffsets(page, "bart")) expect(o.off, o.id).toBeLessThan(1.5);
    });

    test.describe("with motion", () => {
      test.use({ reducedMotion: "no-preference" });

      test("going to one system is one Glide: the dots ride out with the lines, and back", async ({ page }) => {
        await open(page, "/map/");
        await marks(page, 50);
        await switchOff(page, vp.name === "phone", ["Caltrain", "VTA", "Muni"]);
        await run(page, 1500);
        // A dot on a straight stretch of one of the outer lines, so its distance from the centreline is its line's.
        const pick = (await soloOffsets(page, "bart")).filter((o) => Math.abs(o.want) >= 5 && Math.abs(o.signed - o.want) < 0.3).sort((a, b) => Math.abs(b.want) - Math.abs(a.want))[0];
        expect(pick, "a BART dot on a straight stretch").toBeTruthy();
        // Frame by frame from the switch: the clock held, so nothing moves but what the frames move.
        const sample = async () => {
          const out: number[] = [];
          for (let f = 0; f < 30; f++) {
            await run(page, 16);
            const o = (await soloOffsets(page, "bart")).find((x) => x.id === pick.id)!;
            out.push(o.signed / o.want);
          }
          return out;
        };
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
        await switchOff(page, vp.name === "phone", ["VTA"]);
        const back = await sample();
        await switchOff(page, vp.name === "phone", ["VTA"]);
        const out = await sample();
        const said = (xs: number[]) => xs.map((k) => k.toFixed(2)).join(" ");
        // Back to the centreline and out to the line again: frames on the way, never overshooting, there at the end.
        expect(back.some((k) => k > 0.1 && k < 0.9), said(back)).toBe(true);
        expect(back.at(-1)!, said(back)).toBeLessThan(0.03);
        expect(out.some((k) => k > 0.1 && k < 0.9), said(out)).toBe(true);
        for (let i = 1; i < out.length; i++) expect(out[i], said(out)).toBeGreaterThanOrEqual(out[i - 1] - 0.02);
        expect(out.at(-1)!, said(out)).toBeGreaterThan(0.97);
        expect(Math.max(...out), said(out)).toBeLessThan(1.03);
      });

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
          // Both clocks held until the moment is chosen: the page's offset from the service's is then exactly the
          // device's error. Left running, the offset also carries however long the heartbeat took to be read, which a
          // busy runner stretches by seconds, and a train covers 20-40 m of every one of them (#221).
          await open(page, "/map/", { deviceAt, serviceAt: AS_OF, held: true });
          await marks(page, 50);
          // The same moment on the service's clock in both runs: 20 s after the fixture. The map redraws its marks when
          // the fastest has moved a pixel or two, at least every MAX_FRAME_MS (10 s) at this zoom, so a page only shows
          // that moment once a frame has been drawn after it. Two pages at different points of that timer, one frame
          // in and one not, differ by what the trains did in 20 s (a train 396 m from its next stop, #221). Jump the
          // page's timers past the longest wait, so the next frames are due in both, and let them run. (`run` for the
          // whole 11 s draws every frame of it: a minute of software GL at 1440×900.)
          await page.clock.setFixedTime(deviceAt + 20_000);
          await page.clock.fastForward(11_000);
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

      test("tapping another system's train picks it: the address, its card in the sheet, a close button", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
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
        // Board 31's card: its system and line, where it is, how its place is known with its mark.
        await expect(card.locator("h3")).toHaveText(/^(BART|VTA light rail) · /);
        await expect(card.locator("[data-line-swatch]")).toHaveCount(1);
        await expect(card.locator("[data-state]")).toHaveCount(1);
        await expect(card.locator("a")).toHaveCount(0);
        await expect(card.getByRole("button", { name: "Stop following this train" })).toHaveCount(1);
        // It is its badge, pulsing: the Signal loop, the one thing that loops.
        await expect.poll(async () => JSON.stringify((await drawn(page)).filter((d) => d.picked).map((d) => d.id))).toBe(JSON.stringify([target!.id]));
        await expect(page.locator("[data-badge]")).toHaveAttribute("data-kind", target!.id.startsWith("bart:") ? "metro-train" : "light-rail");
        await expect.poll(() => page.locator("[data-badge] [data-pulse]").evaluate((el) => el.getAnimations().some((a) => a.effect?.getTiming().iterations === Infinity))).toBe(true);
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
      await run(page, 3000);
      const b = await drawn(page);
      for (const d of b) if (a.has(d.id)) expect(d.alongM, d.id).toBe(a.get(d.id));
      // The picked train's badge holds a still ring.
      await expect(page.locator("[data-badge]")).toHaveAttribute("data-still", "");
      expect(await page.locator("[data-badge]").evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      expect(await page.evaluate(() => (window as unknown as W).__caltripMap.queryRenderedFeatures({ layers: ["vehicle-rings"] }).length)).toBe(0);
      await expect(page.locator('section[aria-label="The train you picked"] h3')).toHaveText("Following BART · Yellow line to San Bruno");
    });

    test("the Area sheet at Millbrae lists BART's next departures with their source", async ({ page }) => {
      await open(page, "/map/millbrae/", { views: { network: NETWORK, "connections/millbrae": CONNECTIONS_MILLBRAE } });
      const bart = page.locator('[data-connecting] .ct-js-only [data-change-system="bart"]');
      await expect(bart.locator("h4")).toHaveText("BART");
      await expect(bart.getByRole("list", { name: "BART, next departures" }).locator("[data-change-row]")).toHaveCount(CONNECTIONS_MILLBRAE.systems[0].departures.length);
      await expect(bart.locator("[data-change-row]").first()).toContainText("Red");
      await expect(bart.locator("[data-change-row]").first()).toContainText(/in \d+ min/);
      await expect(bart.locator("[data-change-source]")).toHaveText(/^Estimated from BART[’']s stop times, (just now|\d+ (second|minute)s? ago)$/);
    });

    test("at San Jose Diridon a long line name keeps its destination whole, the time and minutes on its first line", async ({ page }) => {
      test.skip(vp.name !== "desktop", "measured at 1440×900, as board 7");
      // The canvas's moment and its Diridon connections (fixtures/boards-network.json, illustrative): ACE is named
      // "Altamont Commuter Express" in the network file, as the live service sends it.
      await page.clock.install({ time: EVENING });
      await routeLive(page, { "connections/san-jose-diridon": BOARDS["connections/san-jose-diridon"] });
      await page.goto("/map/san-jose-diridon/");
      const ace = page.locator('[data-connecting] .ct-js-only [data-change-system="rail"] [data-change-row]').filter({ hasText: "Altamont Commuter Express" });
      await expect(ace).toHaveCount(1);
      const fit = await ace.evaluate((row) => {
        const box = row.getBoundingClientRect();
        const to = row.querySelector('[class*="_to_"]')!;
        const range = document.createRange();
        range.selectNodeContents(to);
        const rects = [...range.getClientRects()];
        const inside = rects.every((r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5);
        const time = row.querySelector(":scope > time")!.getBoundingClientRect();
        const line = row.querySelector('[class*="_line_"]')!.getBoundingClientRect();
        const mins = row.querySelector('[class*="_chIn_"]')!.getBoundingClientRect();
        return { text: to.textContent, inside, clipped: to.scrollWidth > to.clientWidth + 0.5, height: box.height, timeTop: time.top, lineTop: line.top, timeRight: time.right, minsLeft: mins.left, minsRight: mins.right, rowRight: box.right };
      });
      expect(fit.text).toBe("to Stockton");
      expect(fit.inside).toBe(true);
      expect(fit.clipped).toBe(false);
      expect(fit.height).toBeGreaterThanOrEqual(40);
      // The time sits on the line's first line, at the right.
      expect(Math.abs(fit.timeTop - fit.lineTop)).toBeLessThan(6);
      // The time is in its own column, just left of the minutes, and the minutes end at the row's right.
      expect(fit.timeRight).toBeLessThanOrEqual(fit.minsLeft);
      expect(fit.minsLeft - fit.timeRight).toBeLessThan(20);
      expect(Math.abs(fit.rowRight - fit.minsRight)).toBeLessThan(1);
    });

    test("with the network topic missing, Caltrain still draws from vehicles", { tag: vp.width === 1440 ? "@core" : [] }, async ({ page }) => {
      const caltrain = NETWORK.vehicles.filter((v) => v.system === "caltrain" && v.prev && v.next);
      const vehicles = {
        asOf: NETWORK.asOf, stale: false, source: "511",
        vehicles: caltrain.map((v) => ({ train: v.id, lat: 0, lon: 0, between: [v.prev!.station, v.next!.station], fraction: 0.5, asOf: v.asOf, provenance: "live" })),
      };
      await open(page, "/map/", { views: { network: null, vehicles } });
      for (const v of caltrain) await expect(page.locator(`button[data-train="${v.id}"]`)).toBeAttached();
      await expect.poll(() => page.locator("button[data-train]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== "hidden").length)).toBeGreaterThan(0);
      expect((await drawn(page)).length).toBe(0);
      await expect(card(page, "bart")).toContainText("No live data right now");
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
// SHOTS=<dir> to keep the screenshots (docs/handoff/map-tidy/ for WP21's PR).
for (const vp of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    // The defaults, Caltrain alone and BART alone (WP21: the ring, and trains on their own lines), and an Area.
    const ONLY = (id: string) => ({ caltrain: id === "caltrain", bart: id === "bart", vta: false, muni: false, ferry: false, rail: false });
    for (const [path, name, systems] of [["/map/", "map", null], ["/map/", "map-caltrain", ONLY("caltrain")], ["/map/", "map-bart", ONLY("bart")], ["/map/millbrae/", "map-millbrae", null]] as const) {
      test(`axe, Archivo and a screenshot with marks: ${name} ${vp.width} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme });
        if (systems) await page.addInitScript((s) => localStorage.setItem("caltrip.mapSystems", JSON.stringify(s)), systems);
        await open(page, path, { views: { network: NETWORK, "connections/millbrae": CONNECTIONS_MILLBRAE } });
        await marks(page, systems ? 5 : 50);
        if (path === "/map/millbrae/") await expect(page.locator('[data-change-system="bart"] [data-change-row]').first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await run(page, 1000);
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
        const { default: AxeBuilder } = await import("@axe-core/playwright");
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${vp.width}-${theme}.png` });
      });
    }
  }
}

// A network view whose moment is days from the page's clock (the fixture is Thanksgiving 11:43 AM; the page's clock
// here is Tuesday, Dec 1, 5:57 PM). The page has no heartbeat to correct its clock by, so the view is days old to it.
// #234: past 10 minutes behind the page's clock a view is set aside, and the page draws what it draws with no live
// service: the timetable's Caltrain trains for the minute, no row saying "reported", and no other system's days-old
// places as if they were now; the header still says how old the last report is.
test.describe("a network view days from the page's clock", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  /** The trains list's numbers and the ids drawn on the map, a moment after the map is up. */
  async function seen(page: Page, views: Record<string, unknown>) {
    await page.clock.install({ time: EVENING });
    await routeLive(page, views);
    await page.goto("/map/");
    await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
    await expect(page.locator("[data-trains] button[data-train-row]").first()).toBeVisible();
    await page.waitForTimeout(500);
    return page.evaluate(() => ({
      rows: [...document.querySelectorAll<HTMLElement>("[data-trains] button[data-train-row]")].map((b) => b.dataset.trainRow!).sort(),
      drawn: (window as unknown as W).__caltripTrains().map((d) => d.id).sort(),
      // The rows' own words (the train key under them says "Just reported" whatever is drawn).
      reported: [...document.querySelectorAll("[data-trains] button[data-train-row]")].some((b) => /\breported\b/.test(b.textContent ?? "")),
      header: document.querySelector("header h1")?.parentElement?.textContent ?? "",
      positions: document.querySelector("[data-trains]")?.textContent ?? "",
    }));
  }

  test("is set aside (#234): the timetable's trains alone, no row says reported, no other system's marks, and the header keeps its age", { tag: "@core" }, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const without = await seen(await ctx.newPage(), {});
    expect(without.rows.length, "the timetable places trains at 5:57 PM").toBeGreaterThan(5);
    expect(without.reported, "with no live service, no row says reported").toBe(false);
    const page = await ctx.newPage();
    const withOld = await seen(page, { network: NETWORK });
    const old = NETWORK.vehicles.filter((v) => v.system === "caltrain").map((v) => v.id);
    expect(old.length, "the fixture has Caltrain trains").toBeGreaterThan(0);
    // The list and the map are what they are with no live service.
    expect(withOld.rows, "the timetable's trains, and only those").toEqual(without.rows);
    expect(withOld.reported, "no row says it was reported").toBe(false);
    expect(withOld.drawn.filter((id) => id.includes(":")), "no other system's days-old marks").toEqual([]);
    // What the page shows instead is said: the header's age, and why the positions are the timetable's.
    expect(withOld.header).toMatch(/Stale\. Where this data comes from · \d+ min/);
    expect(withOld.positions).toContain("511's last report is more than 10 minutes old, so it isn't used.");
    // Each counts its lines first (WP32): this week's network file's.
    for (const [id, lines] of [["bart", "6 lines"], ["vta", "4 lines"], ["muni", "6 lines"]]) {
      await expect(page.locator(`[data-system-card='${id}'] [data-head]`), id).toHaveText(new RegExp(`, ${lines} · Live data is more than 10 minutes old$`));
    }
    // The same view, current (moved to the page's clock), is drawn as before.
    const now = await seen(await ctx.newPage(), { network: EVENING_NETWORK });
    expect(now.reported, "a current view's trains say reported").toBe(true);
    expect(now.drawn.filter((id) => id.includes(":")).length, "other systems' marks are drawn").toBeGreaterThan(0);
    await ctx.close();
  });
});

// Review on #254: with no timetable, the live update path drew the view but never cleared it once it went. The
// service worker is blocked so the timetable's failed load can't be served from its cache instead.
test.describe("a network view that ages with no timetable", () => {
  test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  test("with no timetable, a view that ages past 10 minutes in an open tab takes its marks and rows with it", async ({ page }) => {
    await page.route("**/map/timetable.json", (route) => route.fulfill({ status: 500, body: "test: no timetable" }));
    await page.clock.install({ time: EVENING });
    await routeLive(page, { network: EVENING_NETWORK });
    await page.goto("/map/");
    await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
    const drawnNow = () => page.evaluate(() => (window as unknown as W).__caltripTrains().length);
    await expect.poll(drawnNow, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect(page.locator("[data-trains] button[data-train-row]").first()).toBeVisible();
    await page.clock.runFor(11 * 60_000);
    await expect.poll(drawnNow, { timeout: 15_000 }).toBe(0);
    await expect(page.locator("[data-trains] button[data-train-row]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("[data-trains]")).toContainText("The timetable couldn’t load here.");
  });
});
