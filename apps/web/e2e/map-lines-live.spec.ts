// Lines with every system's trains and picks (WP31, #269 and #236): on the e2e build's fixture network
// (fixtures/network.json), a BART train sits on its line between the two stops its row in the strip names; a tap on
// the drawing picks it or a station and a second lets it go, one pick at a time in the address; the strip's select and
// its stops' chips choose the line; a page opened with a pick shows it; the keyboard alone reaches a train and back.
// Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The trains' layer is its own spec's
// (map-lines-trains.spec.ts).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { pressStation } from "./lines";
import { LIVE } from "./live";
import { AS_OF, NETWORK } from "./fixtures/marks";

test.use({ serviceWorkers: "block" });

type Model = { stations: { id: string; name: string; system: string; lines: string[] }[]; lines: { id: string; system: string; stops: { station: number }[] }[] };
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 390, height: 844 }] as const;

/** The network view as a snapshot, and a heartbeat with the service's clock at the view's minute. */
async function serve(page: Page) {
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
}

async function open(page: Page, path = "/map/lines/", live: "network" | "failing" = "network") {
  await page.clock.install({ time: AS_OF });
  if (live === "network") await serve(page);
  else await page.route(`${LIVE}/**`, (route) => route.fulfill({ status: 503, body: "test: the live service is down" }));
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  // The strip is here once the Bay's pane and the diagram are.
  await expect(page.locator("#map-pane [data-strip]")).toBeAttached({ timeout: 20_000 });
}
const model = (page: Page) => page.evaluate(async () => (await (await fetch("/map/diagram.json")).json()) as Model);
const stopsOf = (m: Model, line: string) => m.lines.find((l) => l.id === line)!.stops.map((s) => m.stations[s.station]!.id);

/** A BART Green train between two stops next to each other on the line, both on the diagram. */
async function greenTrain(page: Page) {
  const m = await model(page);
  const stops = stopsOf(m, "bart:green");
  const v = NETWORK.vehicles.find((x) => x.line === "bart:green" && !x.standing && x.prev && x.next
    && Math.abs(stops.indexOf(x.prev.station) - stops.indexOf(x.next.station)) === 1 && stops.includes(x.prev.station))!;
  expect(v, "a Green train between two stops in the fixture").toBeTruthy();
  return { v, m, stops };
}

const mark = (page: Page, id: string) => page.locator(`[data-lines-region] button[data-train="${id}"]`);
const stationMark = (page: Page, id: string) => page.locator(`[data-lines-region] [data-station="${id}"], [data-lines-region] [data-join~="${id}"]`).first();
/** A Green stop no train's mark sits on at the fixture's minute, nor any other station's join: 16th Street / Mission. */
const OPEN_STOP = "bart:901509";

/** The picked card's top is in the part of the sheet's list that shows (the list is the card's nearest scroller). */
const cardTopShows = (l: Locator) => l.evaluate((el) => {
  let at = el.parentElement;
  while (at && !/(auto|scroll)/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  const r = el.getBoundingClientRect(), box = (at ?? document.documentElement).getBoundingClientRect();
  return r.top >= Math.max(box.top, 0) - 1 && r.top < Math.min(box.bottom, innerHeight) - 24;
});
const strip = (page: Page) => page.locator("#map-pane [data-strip]");
const row = (page: Page, id: string) => page.locator(`#map-pane [data-train-row="${id}"]`);
const card = (page: Page) => page.locator('#map-pane section[aria-label="The train you picked"]');
const stationCard = (page: Page) => page.locator('#map-pane section[aria-label="The station you picked"]');
const centre = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const axe = async (page: Page, what: string) => {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), what).toEqual([]);
};
/** The part of the region a mark can be seen in: clear of the desktop pane, or above the phone's sheet. */
async function inVisiblePart(page: Page, l: Locator) {
  const c = await centre(l);
  const vp = page.viewportSize()!;
  const pane = await page.locator("#map-pane > *").first().boundingBox();
  expect(c.x).toBeGreaterThan(0);
  expect(c.y).toBeGreaterThan(72);
  if (vp.width >= 900 && pane) expect(c.x).toBeLessThan(pane.x);
  else if (pane) expect(c.y).toBeLessThan(pane.y);
  else expect(c.x).toBeLessThan(vp.width);
}

/** A card's close mark: a cross with its name and no words, a 44px target in the card's top right corner. */
async function closeMarkShows(c: Locator, name: string) {
  await expect(c.getByText(/^(Stop following|Let it go)/)).toHaveCount(0);
  const x = c.getByRole("button", { name, exact: true });
  await expect(x).toBeVisible();
  await expect(x).toHaveText("");
  await expect(x.locator("svg")).toBeVisible();
  const [b, cb] = [(await x.boundingBox())!, (await c.boundingBox())!];
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(cb.x + cb.width - (b.x + b.width)).toBeLessThan(12);
  expect(b.y - cb.y).toBeLessThan(12);
}
const stationName = async (page: Page, id: string) => (await model(page)).stations.find((s) => s.id === id)!.name;

for (const vp of VIEWPORTS) {
  test.describe(`at ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: vp });

    test("a BART train's mark is on its line between the two stops its row names; a tap picks it and a second lets it go", { tag: vp.width === 1440 ? "@core" : [] }, async ({ page }) => {
      await open(page);
      const { v } = await greenTrain(page);
      const m = mark(page, v.id);
      await expect(m).toBeAttached();
      // The mark between its two stops' marks, on both axes (a little slack for the mark's own size).
      const [a, b, t] = await Promise.all([centre(stationMark(page, v.prev!.station)), centre(stationMark(page, v.next!.station)), centre(m)]);
      for (const k of ["x", "y"] as const) {
        expect(t[k]).toBeGreaterThanOrEqual(Math.min(a[k], b[k]) - 16);
        expect(t[k]).toBeLessThanOrEqual(Math.max(a[k], b[k]) + 16);
      }
      await m.scrollIntoViewIfNeeded();
      await m.click();
      await expect(page).toHaveURL(new RegExp(`[?&]train=${encodeURIComponent(v.id)}`));
      await expect(m).toHaveAttribute("data-picked", "");
      await expect(card(page)).toBeAttached();
      await expect(strip(page)).toHaveAttribute("data-strip", "bart:green");
      await expect(row(page, v.id)).toHaveAttribute("aria-pressed", "true");
      // Its row is between the two stops: the stop rows either side of it are the ones it is between.
      const around = await row(page, v.id).evaluate((el) => {
        const li = el.closest("li")!;
        const stopOf = (x: Element | null, dir: "previousElementSibling" | "nextElementSibling"): string | null => {
          for (let at = x; at; at = at[dir]) {
            const s = at.querySelector("[data-stop-row]");
            if (s) return s.getAttribute("data-stop-row");
          }
          return null;
        };
        return [stopOf(li.previousElementSibling, "previousElementSibling"), stopOf(li.nextElementSibling, "nextElementSibling")];
      });
      expect(around.sort()).toEqual([v.prev!.station, v.next!.station].sort());
      if (vp.width < 900) {
        // Picked at peek: the sheet is raised to half at the train's card, and the strip's following the pick to its
        // line and row doesn't scroll the card away.
        await expect(page.locator('[data-sheet="half"]')).toBeAttached();
        await expect.poll(() => cardTopShows(card(page)), { timeout: 3_000 }).toBe(true);
        await expect(card(page)).toBeInViewport();
      }
      await m.click();
      await expect(page).not.toHaveURL(/[?&]train=/);
      await expect(m).not.toHaveAttribute("data-picked", "");
      await expect(row(page, v.id)).toHaveAttribute("aria-pressed", "false");
    });

    test("a station's mark picks it with ?stop= in the address, and picking a train clears it", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      await open(page);
      const { v, stops } = await greenTrain(page);
      const st = OPEN_STOP;
      expect(stops, "the stop is on Green").toContain(st);
      const sm = stationMark(page, st);
      await pressStation(page, st);
      await expect(page).toHaveURL(new RegExp(`[?&]stop=${encodeURIComponent(st)}`));
      await expect(stationCard(page)).toBeAttached();
      await expect(sm).toHaveAttribute("data-picked", "");
      await mark(page, v.id).scrollIntoViewIfNeeded();
      await mark(page, v.id).click();
      await expect(page).toHaveURL(new RegExp(`[?&]train=${encodeURIComponent(v.id)}`));
      await expect(page).not.toHaveURL(/[?&]stop=/);
      await expect(stationCard(page)).toHaveCount(0);
    });

    test("a station's name and its 44px target pick it too, and with a train picked a press on a name picks the station", async ({ page }) => {
      await open(page);
      const st = OPEN_STOP;
      await pressStation(page, st, "name");
      await expect(page).toHaveURL(new RegExp(`[?&]stop=${encodeURIComponent(st)}`));
      await expect(stationCard(page)).toBeAttached();
      // A second press, 12px off the mark, lets it go: the target is the station's, not the empty drawing's.
      await pressStation(page, st, "off");
      await expect(page).not.toHaveURL(/[?&]stop=/);
      await pressStation(page, st, "off");
      await expect(page).toHaveURL(new RegExp(`[?&]stop=${encodeURIComponent(st)}`));
      // Following a train, a press on a station's name picks the station and lets the train go.
      const { v } = await greenTrain(page);
      await mark(page, v.id).scrollIntoViewIfNeeded();
      await mark(page, v.id).click();
      await expect(page).toHaveURL(new RegExp(`[?&]train=${encodeURIComponent(v.id)}`));
      await pressStation(page, st, "name");
      await expect(page).toHaveURL(new RegExp(`[?&]stop=${encodeURIComponent(st)}`));
      await expect(page).not.toHaveURL(/[?&]train=/);
      await expect(stationCard(page)).toBeAttached();
    });

    test("a page opened with ?train= shows that train in the visible part of the region", { tag: vp.width === 1440 ? "@core" : [] }, async ({ page }) => {
      // A train far from San Francisco, where Lines would open without one.
      const far = NETWORK.vehicles.find((x) => x.line === "bart:yellow" && x.destination === "Pittsburg / Bay Point" && x.prev?.station === "bart:walnut-creek-bart")!;
      await open(page, `/map/lines/?train=${encodeURIComponent(far.id)}`);
      await expect(mark(page, far.id)).toHaveAttribute("data-picked", "");
      await expect.poll(async () => {
        try {
          await inVisiblePart(page, mark(page, far.id));
          return true;
        } catch {
          return false;
        }
      }, { timeout: 5_000 }).toBe(true);
    });

    for (const theme of ["light", "dark"] as const) {
      test(`passes axe in ${theme} with a train picked and with a station picked`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await open(page);
        const { v } = await greenTrain(page);
        await mark(page, v.id).scrollIntoViewIfNeeded();
        await mark(page, v.id).click();
        await expect(card(page)).toBeAttached();
        // Each card's way out is its close mark (the owner's review, 2026-12-15), in this theme too.
        await closeMarkShows(card(page), "Stop following this train");
        await axe(page, `${theme}, a train picked`);
        await pressStation(page, OPEN_STOP);
        await expect(stationCard(page)).toBeAttached();
        await closeMarkShows(stationCard(page), `Close ${await stationName(page, OPEN_STOP)}’s card`);
        await axe(page, `${theme}, a station picked`);
      });
    }

    test("each card's close mark lets its pick go and sends focus where the words did", async ({ page }) => {
      await open(page);
      const { v } = await greenTrain(page);
      // A train picked from its row: the close mark lets it go and focus goes back to the row.
      await toStrip(page);
      await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
      await row(page, v.id).click();
      await expect(card(page)).toBeAttached();
      await card(page).getByRole("button", { name: "Stop following this train" }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(page).not.toHaveURL(/[?&]train=/);
      await expect(row(page, v.id)).toBeFocused();
      // A station picked on the drawing: its close mark lets it go and focus goes to its row in the strip.
      await pressStation(page, OPEN_STOP);
      await expect(stationCard(page)).toBeAttached();
      await stationCard(page).getByRole("button", { name: /^Close .*’s card$/ }).click();
      await expect(stationCard(page)).toHaveCount(0);
      await expect(page).not.toHaveURL(/[?&]stop=/);
      await expect(page.locator(`#map-pane [data-strip] [data-stop-row="${OPEN_STOP}"]`)).toBeFocused();
    });
  });
}

test.describe("with the live service down", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("every Caltrain train in the strip, placed by the timetable alone, has its mark on the drawing", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/lines/", "failing");
    await expect(strip(page)).toHaveAttribute("data-strip", "caltrain");
    const rows = strip(page).locator("[data-train-row]");
    await expect(rows.first()).toBeAttached();
    const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-train-row")!));
    for (const id of ids) await expect(mark(page, id), `train ${id}'s mark`).toBeAttached();
  });
});

/**
 * The strip where a rider can use it: on a phone, the sheet raised from peek to half at it by a line chosen on the
 * drawing (Caltrain's, the line shown at first), as item 6 has it; from 900px it is in the pane already.
 */
async function toStrip(page: Page) {
  if (page.viewportSize()!.width >= 900) return;
  await page.locator('[data-lines-region] path[data-line="caltrain"]').first().dispatchEvent("click");
  await expect(page.locator('[data-sheet="half"]')).toBeAttached();
  await expect(page.getByRole("combobox", { name: "Line", exact: true })).toBeInViewport();
}

for (const vp of VIEWPORTS) {
  test.describe(`the strip at ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: vp });

    test("choosing BART Green shows Green's stops and trains and no other line's", { tag: vp.width === 390 ? "@core" : [] }, async ({ page }) => {
      await open(page);
      await toStrip(page);
      await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
      await expect(strip(page)).toHaveAttribute("data-strip", "bart:green");
      const { m } = await greenTrain(page);
      const stopRows = await strip(page).locator("[data-stop-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-stop-row")));
      expect(stopRows).toEqual(stopsOf(m, "bart:green"));
      const trainRows = await strip(page).locator("[data-train-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-train-row")));
      expect(trainRows.length).toBeGreaterThan(0);
      const green = new Set(NETWORK.vehicles.filter((x) => x.line === "bart:green").map((x) => x.id));
      for (const id of trainRows) expect(green.has(id!), id!).toBe(true);
      await expect(strip(page).locator("h3")).toContainText("Green line");
      await expect(strip(page).locator("h3")).toContainText(`${trainRows.length} train`);
      // The drawing casts the chosen line.
      await expect(page.locator('[data-lines-region] [data-chosen="bart:green"]').first()).toBeAttached();
    });

    test("a station picked on the drawing with the list scrolled down the strip brings its card into view (board 6)", async ({ page }) => {
      await open(page);
      await toStrip(page);
      await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
      // The pane's list scrolled to its end, far below the card's place at its top.
      await strip(page).evaluate((el) => {
        let at = el.parentElement;
        while (at && !/(auto|scroll)/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
        at!.scrollTop = at!.scrollHeight;
      });
      await pressStation(page, OPEN_STOP);
      await expect(page).toHaveURL(new RegExp(`[?&]stop=${encodeURIComponent(OPEN_STOP)}`));
      await expect.poll(() => cardTopShows(stationCard(page)), { timeout: 3_000 }).toBe(true);
      await expect(stationCard(page)).toBeInViewport();
      if (vp.width < 900) await expect(page.locator('[data-sheet="half"]')).toBeAttached();
    });

    test("a stop's Yellow chip switches to Yellow with that stop in view and focused", async ({ page }) => {
      await open(page);
      await toStrip(page);
      await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
      const m = await model(page);
      const both = stopsOf(m, "bart:green").find((id) => m.stations.find((s) => s.id === id)!.lines.includes("bart:yellow"))!;
      const chip = strip(page).locator(`li:has([data-stop-row="${both}"])`).getByRole("button", { name: "Show this stop on the Yellow line" });
      await chip.click();
      await expect(strip(page)).toHaveAttribute("data-strip", "bart:yellow");
      const stop = strip(page).locator(`[data-stop-row="${both}"]`);
      await expect(stop).toBeFocused();
      await expect(stop).toBeInViewport();
    });
  });
}

test.describe("the strip", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a system switched off takes its line out of the strip, with its trains, and switched on brings it back", async ({ page }) => {
    await open(page);
    await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
    await expect(strip(page).locator('[data-train-row^="bart:"]').first()).toBeAttached();
    // The switches are under the pane's On the map tab (the owner's review, 2026-12-15); the strip, under Line.
    const bart = page.getByRole("switch", { name: "BART on the map" });
    await page.locator("#map-pane").getByRole("tab", { name: "On the map" }).click();
    await bart.click();
    await expect(bart).not.toBeChecked();
    await page.locator("#map-pane").getByRole("tab", { name: "Line" }).click();
    // Nothing of BART's is drawn, so nothing of it is offered as a pick: the strip shows Caltrain.
    await expect(page.locator('[data-lines-region] [data-train^="bart:"]')).toHaveCount(0);
    await expect(strip(page)).toHaveAttribute("data-strip", "caltrain");
    await expect(page.getByRole("combobox", { name: "Line", exact: true })).toHaveValue("caltrain");
    await expect(strip(page).locator('[data-train-row^="bart:"]')).toHaveCount(0);
    await page.locator("#map-pane").getByRole("tab", { name: "On the map" }).click();
    await bart.click();
    await page.locator("#map-pane").getByRole("tab", { name: "Line" }).click();
    await expect(strip(page)).toHaveAttribute("data-strip", "bart:green");
  });

  test("a standing train's row says so on screen", async ({ page }) => {
    await open(page);
    const v = NETWORK.vehicles.find((x) => x.line === "bart:green" && x.standing)!;
    expect(v, "a Green train standing in the fixture").toBeTruthy();
    await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
    // The words drawn (the sentence a screen reader hears says "at …" instead).
    await expect(row(page, v.id).getByText(/ · standing here$/)).toBeVisible();
  });

  test("a stroke on the drawing chooses its line", async ({ page }) => {
    await open(page);
    await page.locator('[data-lines-region] path[data-line="bart:orange"]').first().dispatchEvent("click");
    await expect(strip(page)).toHaveAttribute("data-strip", "bart:orange");
  });
});

test.describe("the keyboard alone", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("from the select to a BART train picked and back: every step visible, the mark ringed", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const { v } = await greenTrain(page);
    const select = page.getByRole("combobox", { name: "Line", exact: true });
    await select.focus();
    await select.selectOption("bart:green");
    await expect(select).toBeFocused();
    // Tab down the strip to the train's row: every stop on the way takes focus, visibly.
    let n = 0;
    while (!(await row(page, v.id).evaluate((el) => el === document.activeElement))) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      await expect(focused).toBeInViewport();
      expect(await focused.evaluate((el) => {
        const cs = getComputedStyle(el);
        return cs.outlineStyle !== "none" || cs.boxShadow !== "none";
      }), "a visible focus ring").toBe(true);
      expect(++n, "the row is reached by Tab").toBeLessThan(200);
    }
    await expect(mark(page, v.id)).toHaveAttribute("data-ringed", "");
    await page.keyboard.press("Enter");
    await expect(row(page, v.id)).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp(`[?&]train=${encodeURIComponent(v.id)}`));
    // The polite line says the pick once.
    await expect(page.locator("[data-pick-said]")).toHaveText(new RegExp(`^Following the Green line train to ${v.destination}$`));
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/[?&]train=/);
    await expect(row(page, v.id)).toBeFocused();
    // "Stop following" returns focus to the row too.
    await page.keyboard.press("Enter");
    await card(page).getByRole("button", { name: /^Stop following/ }).click();
    await expect(row(page, v.id)).toBeFocused();
  });

  test("a row is said in full", async ({ page }) => {
    await open(page);
    const { v, m } = await greenTrain(page);
    await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
    const name = (id: string) => m.stations.find((s) => s.id === id)!.name;
    await expect(row(page, v.id).locator("[data-said]")).toHaveText(new RegExp(`^Green line to ${v.destination}, between ${name(v.prev!.station)} and ${name(v.next!.station)}, estimated from BART’s stop times`));
  });
});

// The owner's review, 2026-12-15: the diagram can be dragged, with no scrollbars drawn; a click and the keys are as before.
test.describe("dragging the diagram", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a drag pans the region with a grab cursor and selects nothing; a click on a train still picks it; the keys still scroll; no scrollbar at 1440", async ({ page }) => {
    await open(page);
    const region = page.locator("[data-lines-region]");
    const at = () => region.evaluate((el) => ({ x: el.scrollLeft, y: el.scrollTop }));
    // No scrollbar is drawn, either way, and the region still scrolls both ways.
    expect(await region.evaluate((el) => ({ w: el.offsetWidth - el.clientWidth, h: el.offsetHeight - el.clientHeight }))).toEqual({ w: 0, h: 0 });
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);
    await expect(region).toHaveAttribute("data-drag", "");
    expect(await region.evaluate((el) => getComputedStyle(el).cursor)).toBe("grab");

    // A drag that begins on a train's mark pans and picks nothing.
    const { v } = await greenTrain(page);
    await mark(page, v.id).scrollIntoViewIfNeeded();
    const from = await at();
    const start = await centre(mark(page, v.id));
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 120, start.y - 90, { steps: 8 });
    await expect(region).toHaveAttribute("data-dragging", "");
    expect(await region.evaluate((el) => getComputedStyle(el).cursor)).toBe("grabbing");
    await page.mouse.up();
    await expect(region).not.toHaveAttribute("data-dragging");
    const to = await at();
    expect(Math.abs(to.x - from.x - 120), `scrolled across ${to.x - from.x}`).toBeLessThanOrEqual(2);
    expect(Math.abs(to.y - from.y - 90), `scrolled down ${to.y - from.y}`).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => getSelection()?.toString() ?? "")).toBe("");
    expect(new URL(page.url()).searchParams.get("train")).toBeNull();
    await expect(card(page)).toHaveCount(0);

    // A click, under the slop, on the same train still picks it.
    await mark(page, v.id).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe(v.id);
    await expect(card(page)).toBeVisible();

    // The region is still one tab stop that the arrow keys scroll.
    await region.focus();
    const before = await at();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => { const now = await at(); return now.y > before.y && now.x > before.x; }).toBe(true);
  });
});

test.describe("size by gesture", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("ctrl and the wheel step the size; the region keeps a pinch from zooming the page", async ({ page }) => {
    await open(page);
    const region = page.locator("[data-lines-region]");
    expect(await region.evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-x pan-y");
    const box = (await region.boundingBox())!;
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -120);
    await page.keyboard.up("Control");
    await expect(page.locator("[data-lines-region] [data-diagram]")).toHaveAttribute("data-size", "stops");
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  });
});

// The owner's review, 2026-12-15: two tabs in the Lines pane, under the pick's card. "Line" holds the line chooser and
// the strip, "On the map" the system cards with their switches and chips, the Key and Roads. Real tabs: a tablist,
// the arrow keys, one panel shown; "Line" first, and again whenever a line is chosen on the diagram or a train picked.
test.describe("the pane's two tabs", () => {
  const pane = (page: Page) => page.locator("#map-pane");
  const tab = (page: Page, name: string) => pane(page).getByRole("tab", { name, exact: true });
  const panel = (page: Page, id: "line" | "map") => pane(page).locator(`[data-tab-panel="${id}"]`);
  /** Every control in a panel the keyboard should reach: visible, enabled, not taken out of the tab order. */
  const reachable = (page: Page, id: "line" | "map") => panel(page, id).evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")]
      .filter((e) => e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && e.checkVisibility({ visibilityProperty: true }) && !e.closest("[inert]"))
      .length);

  for (const size of VIEWPORTS) {
    for (const scheme of ["light", "dark"] as const) {
      test(`at ${size.width}, ${scheme}: Line first, On the map a press away, one panel shown, axe clean with each`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ colorScheme: scheme });
        await open(page);
        const list = pane(page).getByRole("tablist", { name: "Lines panel" });
        await expect(list.getByRole("tab")).toHaveText(["Line", "On the map"]);
        await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
        if (size.width < 900) {
          // The phone's sheet: up to half by its glance, where the tabs are.
          await page.locator("[data-sheet-glance]").click();
          await expect(page.locator('[class*="_shell_"]').first()).toHaveAttribute("data-sheet", /half|full/);
        }
        await list.scrollIntoViewIfNeeded();
        await expect(list).toBeVisible();
        // Line: the chooser and the strip; nothing of On the map is shown.
        await expect(pane(page).getByRole("combobox", { name: "Line", exact: true })).toBeVisible();
        await expect(panel(page, "map")).toBeHidden();
        await expect(page.getByRole("switch", { name: "BART on the map" })).toBeHidden();
        await axe(page, `${size.width} ${scheme}, Line`);
        // On the map: the cards, the Key and Roads; the strip is hidden.
        await tab(page, "On the map").click();
        await expect(tab(page, "On the map")).toHaveAttribute("aria-selected", "true");
        await expect(panel(page, "line")).toBeHidden();
        await expect(page.getByRole("switch", { name: "BART on the map" })).toBeVisible();
        await expect(pane(page).getByRole("group", { name: "Key", exact: true })).toBeVisible();
        await expect(pane(page).getByRole("group", { name: "Roads" })).toBeAttached();
        await axe(page, `${size.width} ${scheme}, On the map`);
      });
    }
  }

  test("the keyboard: arrows move between the tabs, and Tab reaches every control in the shown panel and none in the hidden one", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await tab(page, "Line").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "On the map")).toBeFocused();
    await expect(tab(page, "On the map")).toHaveAttribute("aria-selected", "true");
    // One tab stop for the tablist: Line is out of the tab order while On the map is chosen.
    await expect(tab(page, "Line")).toHaveAttribute("tabindex", "-1");
    for (const [id, other] of [["map", "line"], ["line", "map"]] as const) {
      if (id === "line") {
        await tab(page, "On the map").focus();
        await page.keyboard.press("ArrowLeft");
        await expect(tab(page, "Line")).toBeFocused();
      }
      const want = await reachable(page, id);
      expect(want, `controls in ${id}`).toBeGreaterThan(3);
      const reached = new Set<string>();
      for (let i = 0; i < 400; i++) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() => {
          const a = document.activeElement as HTMLElement | null;
          if (!a?.closest("#map-pane")) return null;
          a.dataset.reachedBy ??= String(Math.random());
          return { panel: a.closest<HTMLElement>("[data-tab-panel]")?.dataset.tabPanel ?? "outside", key: a.dataset.reachedBy };
        });
        if (!at) break;
        expect(at.panel, `Tab ${i + 1} with ${id} shown`).not.toBe(other);
        if (at.panel === id) reached.add(at.key);
      }
      expect(reached.size, `every control in ${id}`).toBe(want);
    }
  });

  test("a train picked on the diagram shows Line, with its row; a line chosen on the diagram shows Line too", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const { v } = await greenTrain(page);
    await tab(page, "On the map").click();
    await mark(page, v.id).scrollIntoViewIfNeeded();
    await mark(page, v.id).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe(v.id);
    await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await expect(row(page, v.id)).toBeVisible();
    // Let it go, back to On the map, and choose a line by its stroke.
    await card(page).getByRole("button", { name: /^Stop following/ }).click();
    await tab(page, "On the map").click();
    await page.locator('[data-lines-region] path[data-line="bart:red"]').first().dispatchEvent("click");
    await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await expect(pane(page).getByRole("combobox", { name: "Line", exact: true })).toHaveValue("bart:red");
    // The choice isn't stored: a new visit opens on Line.
    await tab(page, "On the map").click();
    await page.reload();
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
  });

  for (const size of VIEWPORTS) {
    test(`at ${size.width}: a pick let go with On the map shown (its close mark or Escape) shows Line and sends focus to its row, never to the page`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page);
      const { v } = await greenTrain(page);
      const focusIn = () => page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        return { inPane: Boolean(a?.closest("#map-pane")), shown: Boolean(a?.checkVisibility()), tag: a?.tagName };
      });
      // The phone's sheet up to half once, by a stroke, where the strip is; it stays up after each let-go.
      await toStrip(page);
      const pickFromRow = async () => {
        await page.getByRole("combobox", { name: "Line", exact: true }).selectOption("bart:green");
        await row(page, v.id).click();
        await expect(card(page)).toBeAttached();
        await tab(page, "On the map").click();
        await expect(panel(page, "line")).toBeHidden();
      };
      // The train's close mark, by the keyboard.
      await pickFromRow();
      await card(page).getByRole("button", { name: "Stop following this train" }).focus();
      await page.keyboard.press("Enter");
      await expect(card(page)).toHaveCount(0);
      await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
      await expect(row(page, v.id)).toBeFocused();
      expect(await focusIn()).toEqual({ inPane: true, shown: true, tag: "BUTTON" });
      // Escape, with focus on the On the map tab.
      await pickFromRow();
      await tab(page, "On the map").focus();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
      await expect(row(page, v.id)).toBeFocused();
      // A station picked on the drawing while On the map is shown (the tab stays there), let go by its close mark.
      await tab(page, "On the map").click();
      await pressStation(page, OPEN_STOP);
      await expect(stationCard(page)).toBeAttached();
      await expect(tab(page, "On the map")).toHaveAttribute("aria-selected", "true");
      await stationCard(page).getByRole("button", { name: /^Close .*’s card$/ }).focus();
      await page.keyboard.press("Enter");
      await expect(stationCard(page)).toHaveCount(0);
      await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(`#map-pane [data-strip] [data-stop-row="${OPEN_STOP}"]`)).toBeFocused();
      expect((await focusIn()).shown).toBe(true);
    });
  }

  test("leaving Lines by a shortcut and coming back opens on Line", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await tab(page, "On the map").click();
    const views = page.getByRole("navigation", { name: "Map views" });
    await views.getByRole("link", { name: "Bay", exact: true }).click();
    await expect(page).toHaveURL(/\/map\/$/);
    await views.getByRole("link", { name: "Lines", exact: true }).click();
    await expect(page).toHaveURL(/\/map\/lines\/$/);
    await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
  });

  test("on a phone, the Systems button shows On the map and puts focus on its heading", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await expect(tab(page, "Line")).toHaveAttribute("aria-selected", "true");
    await page.locator("button[data-systems-button]").click();
    await expect(tab(page, "On the map")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#bay-systems")).toBeFocused();
    await expect(panel(page, "line")).toBeHidden();
    await expect(page.getByRole("switch", { name: "Caltrain on the map" })).toBeVisible();
  });
});
