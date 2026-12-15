// The trains' layer on Lines and size by gesture (WP31, items 1 and 4), on the e2e build's fixture network
// (fixtures/network.json): a BART train's mark is on its own line's stroke at each of the three sizes, between the two
// stops it is between along that stroke; a press on a station's mark under a train's 44 px target picks the station,
// and the train's own mark the train; with no live service every Caltrain train the strip lists from the timetable
// has its chip; on a phone a pinch steps the size about the point between the fingers and the page itself doesn't
// zoom. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The picks, the strip and ctrl with
// the wheel are map-lines-live.spec.ts's.
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";
import { AS_OF, NETWORK } from "./fixtures/marks";

test.use({ serviceWorkers: "block" });

type Pt = { x: number; y: number };
type Model = { stations: { id: string; x: number; y: number }[]; lines: { id: string; stops: { station: number }[] }[] };

/** The network view as a snapshot, and a heartbeat with the service's clock at the view's minute. */
async function open(page: Page) {
  await page.clock.install({ time: AS_OF });
  await page.route(`${LIVE}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const sse = /^\/sse\/(.+)$/.exec(path), now = /^\/now\/(.+)$/.exec(path);
    const topic = decodeURIComponent((sse ?? now)?.[1] ?? "");
    const headers = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (topic !== "network") return route.fulfill({ status: 503, body: "test: no live service" });
    if (now) return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(NETWORK) });
    return route.fulfill({
      status: 200,
      headers: { ...headers, "cache-control": "no-cache" },
      contentType: "text/event-stream",
      body: `retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(NETWORK)}\n\nevent: heartbeat\ndata: ${JSON.stringify({ now: new Date(AS_OF).toISOString() })}\n\n`,
    });
  });
  await page.goto("/map/lines/");
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.locator("[data-lines-region] [data-trains] [data-train]").first()).toBeAttached({ timeout: 20_000 });
}

/** A BART train between two stops next to each other on its line, with the two stops' places on the drawing. */
async function bartTrain(page: Page) {
  const m = await page.evaluate(async () => (await (await fetch("/map/diagram.json")).json()) as Model);
  const at = (id: string) => m.stations.find((s) => s.id === id)!;
  const v = NETWORK.vehicles.find((x) => {
    if (x.system !== "bart" || x.standing || !x.prev || !x.next) return false;
    const stops = m.lines.find((l) => l.id === x.line)?.stops.map((s) => m.stations[s.station]!.id) ?? [];
    const a = stops.indexOf(x.prev.station), b = stops.indexOf(x.next.station);
    return a >= 0 && b >= 0 && Math.abs(a - b) === 1;
  });
  expect(v, "a BART train between two stops next to each other in the fixture").toBeTruthy();
  const { x: ax, y: ay } = at(v!.prev!.station), { x: bx, y: by } = at(v!.next!.station);
  return { v: v!, a: { x: ax, y: ay }, b: { x: bx, y: by } };
}

/**
 * Where the train's mark is against its line, in the drawing's own units: for each of the line's strokes showing
 * (its own lane, or the trunk it shares at Whole network), whether the mark's centre is on the stroke, and how far
 * along it the mark and the two stops' places (the network file's, which a lane runs beside) are nearest.
 */
function against(page: Page, id: string, line: string, prev: Pt, next: Pt) {
  return page.evaluate(([id, line, prev, next]) => {
    const region = document.querySelector("[data-lines-region]")!;
    const svg = region.querySelector<SVGSVGElement>("[data-diagram] svg")!;
    const r = region.querySelector(`button[data-train="${CSS.escape(id)}"]`)!.getBoundingClientRect();
    const t = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2).matrixTransform(svg.getScreenCTM()!.inverse());
    // An SVG element's box has no stroke, so a straight trunk can be 0 wide or 0 high.
    const shown = (el: Element) => {
      const cs = getComputedStyle(el), box = el.getBoundingClientRect();
      return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && (box.width > 0 || box.height > 0);
    };
    const a = new DOMPoint(prev.x, prev.y), b = new DOMPoint(next.x, next.y);
    const nearest = (p: SVGPathElement, q: DOMPoint) => {
      let best = { l: 0, d: Infinity };
      for (let l = 0, L = p.getTotalLength(); l <= L; l += 0.5) {
        const o = p.getPointAtLength(l), d = Math.hypot(o.x - q.x, o.y - q.y);
        if (d < best.d) best = { l, d };
      }
      return best;
    };
    const strokes = [...svg.querySelectorAll<SVGPathElement>(`path[data-line="${CSS.escape(line)}"], path[data-trunk][data-lines~="${CSS.escape(line)}"]`)].filter(shown);
    return strokes.map((p) => ({ on: p.isPointInStroke(t), mark: nearest(p, t), a: nearest(p, a), b: nearest(p, b) }));
  }, [id, line, prev, next] as const);
}

const size = (page: Page) => page.locator("[data-lines-region] [data-diagram]");

test.describe("trains on the lines", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a BART train's mark is on its own line's stroke, between its two stops, at each size", async ({ page }) => {
    await open(page);
    const { v, a, b } = await bartTrain(page);
    // Lines opens at its own size; then out to Whole network, and in twice to Every stop.
    for (const [sz, button, times] of [["lines", "Zoom in", 0], ["network", "Zoom out", 1], ["stops", "Zoom in", 2]] as const) {
      for (let i = 0; i < times; i++) await page.getByRole("button", { name: button, exact: true }).click();
      await expect(size(page)).toHaveAttribute("data-size", sz);
      const mk = page.locator(`[data-lines-region] button[data-train="${v.id}"]`);
      await expect(mk).toBeAttached();
      const seen = await against(page, v.id, v.line, a, b);
      expect(seen.some((s) => s.on), `on a ${v.line} stroke at ${sz}`).toBe(true);
      // Along the stroke it is on, between the two stops (a line's lane runs a lane or two beside its stations' places).
      const along = seen.filter((s) => s.on && s.a.d < 20 && s.b.d < 20);
      expect(along.length, `both stops on that stroke at ${sz}`).toBeGreaterThan(0);
      for (const s of along) {
        expect(s.mark.l, `after the first stop at ${sz}`).toBeGreaterThanOrEqual(Math.min(s.a.l, s.b.l) - 1);
        expect(s.mark.l, `before the second at ${sz}`).toBeLessThanOrEqual(Math.max(s.a.l, s.b.l) + 1);
      }
    }
  });

  test("a press on a station's mark under a train's target picks the station; the train's own mark picks the train", async ({ page }) => {
    await open(page);
    // Other systems' marks are drawn once the kit's TrainMark has come with the Bay mode: until then a target has
    // nothing drawn in it, and what is the train's own can't be told.
    await expect(page.locator('[data-lines-region] [data-trains] button[data-system="bart"] [data-state]').first()).toBeAttached();
    // A station's painted mark that lies under a train's 44 px target but outside what is drawn of the train, brought
    // into the region's visible part: where the page's own hit test finds the train's button on top, the mark below.
    const spot = await page.evaluate(() => {
      const OWN = "[data-dot], [data-chip], [data-part], [data-host]";
      const region = document.querySelector<HTMLElement>("[data-lines-region]")!;
      const centre = (el: SVGGraphicsElement) => {
        const b = el.getBBox();
        return new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(el.getScreenCTM()!);
      };
      /** The station's mark brought to the region's middle: the train whose target is on top there, if one is and not its own mark. */
      const look = (g: Element, shape: SVGGraphicsElement) => {
        const r = region.getBoundingClientRect(), p = centre(shape);
        region.scrollBy({ left: p.x - (r.left + r.width / 2), top: p.y - (r.top + r.height / 2), behavior: "instant" });
        const q = centre(shape), at = document.elementsFromPoint(q.x, q.y), train = at[0]?.closest<HTMLElement>("[data-train]");
        if (!train || at[0]!.closest(OWN) || !at.includes(shape)) return null;
        // ?stop= is <system>:<id>: another system's station id already is that; a Caltrain station's is caltrain:<id>.
        const id = g.getAttribute("data-station")!, stop = g.getAttribute("data-system") === "caltrain" ? `caltrain:${id}` : id;
        // The train's own mark at its place is on top there, for the press on it after (no other train's target over it).
        const b = train.getBoundingClientRect(), dot = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        const ownOnTop = Boolean(dot?.closest(OWN) && dot.closest("[data-train]") === train);
        return { id, stop, train: train.dataset.train!, x: q.x, y: q.y, score: (ownOnTop ? 4 : 0) + (g.getAttribute("data-system") !== "caltrain" ? 2 : 0) + (train.dataset.system !== "caltrain" ? 1 : 0) };
      };
      const seen: { g: Element; shape: SVGGraphicsElement; score: number }[] = [];
      for (const g of region.querySelectorAll("[data-diagram] svg [data-station]")) {
        const shape = [...g.querySelectorAll<SVGGraphicsElement>("path, circle, rect, ellipse")].find((el) => !el.closest("[data-hit]"));
        const found = shape && look(g, shape);
        if (found) seen.push({ g, shape: shape!, score: found.score });
      }
      // Best: another system's stop (the zero-length stroke of board 23) under another system's train, whose dot is at its place.
      const best = seen.sort((a, b) => b.score - a.score)[0];
      return best ? { found: look(best.g, best.shape), all: seen.length } : null;
    }).then((r) => r?.found ?? null);
    expect(spot, "a station's mark under a train's target in the fixture").toBeTruthy();
    const search = () => new URL(page.url()).searchParams;
    await page.mouse.click(spot!.x, spot!.y);
    await expect.poll(() => search().get("stop"), "the station is picked").toBe(spot!.stop);
    expect(search().get("train"), "and not the train").toBeNull();
    await expect(page.locator(`[data-lines-region] [data-station="${spot!.id}"]`).first()).toHaveAttribute("data-picked", "");

    // The same train's own mark, at its place, picks the train (and lets the station go).
    expect(spot!.score, "a station under another system's train whose own mark is on top at its place").toBeGreaterThanOrEqual(7);
    const own = await page.evaluate((id) => {
      const b = document.querySelector(`[data-lines-region] button[data-train="${CSS.escape(id)}"]`)!.getBoundingClientRect();
      const x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);
      return { x, y, ok: Boolean(top?.closest("[data-part]") && top.closest("[data-train]")?.getAttribute("data-train") === id) };
    }, spot!.train);
    expect(own.ok, "its own mark is on top at its place").toBe(true);
    await page.mouse.click(own.x, own.y);
    await expect.poll(() => search().get("train"), "the train's own mark picks the train").toBe(spot!.train);
    await expect.poll(() => search().get("stop"), "one pick at a time: the station is let go").toBeNull();
  });

  test("with no live service, every Caltrain train the strip lists from the timetable has its chip on the drawing", async ({ page }) => {
    // Every topic 503: the island falls back to the timetable, whose trains between stops the view gives no stop.
    await page.clock.install({ time: EVENING });
    await routeLive(page);
    await page.goto("/map/lines/");
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    const select = page.locator("#lines-line");
    await expect(select).toBeAttached({ timeout: 20_000 });
    if ((await select.inputValue()) !== "caltrain") await select.selectOption("caltrain");
    const rows = page.locator('#map-pane [data-strip="caltrain"] [data-train-row]');
    await expect(rows.first()).toBeAttached({ timeout: 20_000 });
    const listed = (await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-train-row")!))).sort();
    // A weekday evening's trains: some at a station, most between two.
    expect(listed.length).toBeGreaterThan(4);
    const marks = page.locator('[data-lines-region] [data-trains] button[data-train][data-system="caltrain"]');
    await expect.poll(async () => (await marks.evaluateAll((els) => els.map((e) => e.getAttribute("data-train")!))).sort()).toEqual(listed);
    for (const id of listed) await expect(page.locator(`[data-lines-region] [data-trains] button[data-train="${id}"] [data-chip]`)).toContainText(id);
  });
});

test.describe("size by gesture on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** Two fingers pinching about `at`, apart (`by` over 1) or together, as Chromium's own touch input. */
  async function pinch(page: Page, at: Pt, by: number) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.synthesizePinchGesture", { x: at.x, y: at.y, scaleFactor: by, relativeSpeed: 600, gestureSourceType: "touch" });
    await cdp.detach();
  }
  /** The drawing's own point at client `at`, and back. */
  const toUser = (page: Page, at: Pt) =>
    page.evaluate(({ x, y }) => {
      const p = new DOMPoint(x, y).matrixTransform(document.querySelector<SVGSVGElement>("[data-lines-region] [data-diagram] svg")!.getScreenCTM()!.inverse());
      return { x: p.x, y: p.y };
    }, at);
  const toClient = (page: Page, u: Pt) =>
    page.evaluate(({ x, y }) => {
      const p = new DOMPoint(x, y).matrixTransform(document.querySelector<SVGSVGElement>("[data-lines-region] [data-diagram] svg")!.getScreenCTM()!);
      return { x: p.x, y: p.y };
    }, u);

  test("a pinch steps the size about the point between the fingers, and the page doesn't zoom", async ({ page }) => {
    await open(page);
    await expect(size(page)).toHaveAttribute("data-size", "lines");
    // The middle of the part of the region the sheet's peek leaves showing.
    const region = (await page.locator("[data-lines-region]").boundingBox())!;
    const sheet = await page.locator("#map-pane > *").first().boundingBox();
    const bottom = Math.min(region.y + region.height, sheet ? sheet.y : Infinity);
    const at = { x: region.x + region.width / 2, y: (Math.max(region.y, 72) + bottom) / 2 };
    const zoom = () => page.evaluate(() => window.visualViewport?.scale ?? 1);

    // One step for the whole pinch, however far it goes: from Whole network to Lines, not on to Every stop.
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    await expect(size(page)).toHaveAttribute("data-size", "network");
    await pinch(page, at, 3);
    await expect(size(page)).toHaveAttribute("data-size", "lines");
    expect(await zoom()).toBe(1);

    const u = await toUser(page, at);
    await pinch(page, at, 2);
    await expect(size(page)).toHaveAttribute("data-size", "stops");
    expect(await zoom()).toBe(1);
    const kept = await toClient(page, u);
    expect(Math.abs(kept.x - at.x), "the point between the fingers stays put across").toBeLessThan(6);
    expect(Math.abs(kept.y - at.y), "and down").toBeLessThan(6);

    await pinch(page, at, 0.5);
    await expect(size(page)).toHaveAttribute("data-size", "lines");
    expect(await zoom()).toBe(1);
  });
});
