// The live label and its sources card on every screen that has them (docs/screens.md › Where the data comes from): the
// words, the card's rows by each payload's own ages, how it opens and closes, that it stays on screen, and axe with it
// open in both themes. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The rows' words by state
// are in `src/lib/sources.test.ts`. SOURCES_SHOTS=<dir> keeps a picture of each.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

test.use({ serviceWorkers: "block" });

const iso = (secondsAgo: number) => new Date(EVENING.getTime() - secondsAgo * 1000).toISOString();
const at = (clock: string) => `2026-12-01T${clock}:00-08:00`;
const alert = { id: "elev", severity: "minor", title: "Elevator out of service at San Mateo, northbound", body: "Use the ramp at the north end of the platform.", affects: { stationIds: ["san-mateo"], trainNumbers: [], routeIds: [] }, startsAt: at("08:00"), provenance: "live" };
const header = { source: "511", stale: false, asOf: iso(8) };
const alerts = { alerts: [alert], alertsAsOf: iso(170), alertsStale: false };
const trains: [number, string, string, number][] = [[424, "17:48", "limited", 0], [152, "17:55", "local", 4], [526, "18:20", "express", 0], [154, "18:25", "local", 0], [428, "18:48", "limited", 0], [156, "18:55", "local", 0]];
const station = {
  ...header, ...alerts, station: "san-francisco",
  departures: trains.map(([train, departs, service, delayMinutes]) => ({ train: String(train), service, direction: "sb", departs, scheduledAt: at(departs), delayMinutes, status: "scheduled", provenance: "live" })),
};
const trip = {
  ...header, ...alerts, train: "152", service: "local", direction: "sb", serviceDate: "2026-12-01", runsToday: true, status: "running",
  stops: ["san-francisco", "palo-alto"].map((stationId) => ({ stationId, departs: "17:55", scheduledAt: at("17:55"), delayMinutes: 4, status: "upcoming", provenance: "live" })),
  position: { train: "152", lat: 37.77, lon: -122.39, between: ["san-francisco", "san-francisco"], fraction: 0, asOf: iso(14), provenance: "live" },
};
const net = JSON.parse(readFileSync(new URL("./fixtures/network.json", import.meta.url), "utf8")) as { asOf: string; systems: { system: string; asOf: string | null }[] };
const shift = EVENING.getTime() - 41_000 - Date.parse(net.asOf);
/** The recorded view moved to the evening, each system with the age the design draws. */
const network = JSON.parse(JSON.stringify(net), (_k, v) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? new Date(Date.parse(v) + shift).toISOString() : v)) as typeof net;
for (const s of network.systems) s.asOf = s.asOf && iso(s.system === "caltrain" ? 14 : s.system === "bart" ? 22 : 41);
const VIEWS: Record<string, object> = {
  "station/san-francisco": station, "trip/152": trip, network,
  vehicles: { ...header, asOf: iso(14), vehicles: [trip.position] },
  alerts: { ...header, asOf: iso(170), alerts: [alert] },
};

const servers: Server[] = [];
test.afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });
/** 511's views on streams that stay open: a stream that ends reads as stale (plan-second-pass.spec.ts). */
async function serveLive(page: Page, views: Record<string, object>) {
  const server = createServer((req, res) => {
    const m = /^\/(sse|now)\/(.+)$/.exec(new URL(req.url!, "http://x").pathname);
    const view = m ? views[decodeURIComponent(m[2]!)] : undefined;
    const cors = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (!m || !view) return res.writeHead(503, cors).end("test: no live view");
    if (m[1] === "now") return res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(view));
    res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(`id: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\n`);
    const beat = setInterval(() => res.write("event: heartbeat\ndata: {}\n\n"), 10_000);
    req.on("close", () => clearInterval(beat));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  const port = (server.address() as AddressInfo).port;
  await page.route(`${LIVE}/**`, (route) => {
    const u = new URL(route.request().url());
    return route.continue({ url: `http://127.0.0.1:${port}${u.pathname}${u.search}` });
  });
}
async function open(page: Page, path: string, views: Record<string, object> | null = VIEWS) {
  await page.clock.install({ time: EVENING });
  if (views) await serveLive(page, views);
  else await routeLive(page);
  await page.goto(path);
}

const SCREENS = [
  { name: "now", path: "/", index: 0, rows: ["Delays and expected times", "Alerts", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "now-desk", path: "/", index: 1, desk: true, rows: ["Delays and expected times", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "now-line", path: "/", index: 2, desk: true, rows: ["Where the trains are", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "board", path: "/stations/san-francisco/", index: 0, tight: true, rows: ["Delays and expected times", "Alerts", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "plan", path: "/plan/?from=san-francisco&to=palo-alto", index: 0, rows: ["Delays and expected times", "Alerts", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "ride", path: "/ride/152/", index: 0, rows: ["This train’s delay", "Where this train is", "Alerts", "Scheduled times"], full: /^Live · \d+ s ago$/ },
  { name: "alerts", path: "/alerts/", index: 0, rows: ["Alerts"], full: /^Live · 3 min ago$/ },
  { name: "map", path: "/map/", index: 0, tight: true, rows: ["Caltrain", "BART", "VTA light rail", "Muni Metro", "Scheduled times"], full: /^Live · \d+ s ago$/ },
];
const SIZES = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const trigger = (page: Page, index = 0) => page.getByRole("button", { name: /Where this data comes from$/ }).nth(index);
const cardOf = async (page: Page, index = 0) => page.locator(`[id="${await trigger(page, index).getAttribute("aria-controls")}"]`);
/** The label as it is seen: the button's words and the age beside them, without the text only a screen reader gets. */
const label = (page: Page, index = 0) => trigger(page, index).locator("..").evaluate(seen);
/** What the button itself shows. */
const shown = (page: Page, index = 0) => trigger(page, index).evaluate(seen);
const seen = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".ct-sr").forEach((e) => e.remove());
  return copy.textContent!.replace(/\s+/g, " ").trim();
};
const says = (page: Page, words: RegExp, index = 0) => expect.poll(() => label(page, index), { timeout: 30_000 }).toMatch(words);

for (const size of SIZES) {
  test.describe(`at ${size.width}`, () => {
    test.use({ viewport: size });
    for (const s of SCREENS.filter((x) => !x.desk || size.width >= 960)) {
      test(`${s.name}: the label, its card's rows, on screen and clear of axe in both themes`, { tag: size.width === 390 && ["now", "map"].includes(s.name) ? "@core" : [] }, async ({ page }) => {
        await open(page, s.path);
        const compact = s.tight && size.width < 600;
        await says(page, compact ? /^Live · \d+ s$/ : s.full, s.index);
        await trigger(page, s.index).scrollIntoViewIfNeeded();
        // The whole pill is the button's, the age and the chevron too: 44px to touch.
        const pill = await trigger(page, s.index).evaluate((b) => {
          const r = b.parentElement!.getBoundingClientRect(), mid = r.top + r.height / 2;
          const at: [number, number][] = [[r.left + 2, mid], [r.right - 2, mid], [r.right - 14, mid], [r.left + r.width / 2, r.top + 1], [r.left + r.width / 2, r.bottom - 1]];
          return { height: r.height, hits: at.map(([x, y]) => document.elementFromPoint(x, y) === b) };
        });
        expect(pill.height).toBeGreaterThanOrEqual(44);
        expect(pill.hits).toEqual([true, true, true, true, true]);
        await trigger(page, s.index).click();
        const card = await cardOf(page, s.index);
        await expect(card).toBeVisible();
        expect(await card.locator("li > div > p:first-child").allTextContents()).toEqual(s.rows);
        const c = (await card.boundingBox())!;
        expect(c.x).toBeGreaterThanOrEqual(8);
        expect(c.x + c.width).toBeLessThanOrEqual(size.width - 8 + 0.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll").toBe(true);
        // With focus on it, and after the age has moved on (Alerts' is in minutes), the button's name holds what it shows.
        const b = trigger(page, s.index);
        await expect(b).toBeFocused();
        if (s.name !== "alerts") {
          const before = await label(page, s.index);
          await page.clock.fastForward(2_000);
          await expect.poll(() => label(page, s.index)).not.toBe(before);
        }
        await expect(b).toHaveAccessibleName("Live. Where this data comes from");
        expect(await shown(page, s.index)).toBe("Live");
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
          expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`), scheme).toEqual([]);
          if (process.env.SOURCES_SHOTS) await page.screenshot({ path: `${process.env.SOURCES_SHOTS}/${s.name}-${size.width}-${scheme}.png` });
        }
        await page.keyboard.press("Escape");
        await expect(card).toBeHidden();
      });
    }
  });
}

test.describe("how it behaves", () => {
  test.use({ viewport: SIZES[1] });

  test("on the map, a press outside closes the card and picks nothing", { tag: "@core" }, async ({ page }) => {
    await open(page, "/map/");
    await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
    await says(page, /^Live/);
    await trigger(page).click();
    const p = await page.evaluate(() => {
      const w = window as unknown as { __caltripTrains(): { id: string; at: [number, number] }[]; __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement } };
      const box = w.__caltripMap.getContainer().getBoundingClientRect();
      return w.__caltripTrains().map((t) => { const q = w.__caltripMap.project(t.at); return { x: q.x + box.x, y: q.y + box.y }; }).find((q) => q.x > 500 && q.x < 1000 && q.y > 100 && q.y < 760)!;
    });
    await page.mouse.click(p.x, p.y);
    await expect(await cardOf(page)).toBeHidden();
    expect(new URL(page.url()).search).toBe("");
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => new URL(page.url()).search, "the next press is the map's").not.toBe("");
  });

  test("the keyboard: focus opens it after a rest, Escape closes it, Enter opens it, and focus stays put", async ({ page }) => {
    await open(page, "/stations/san-francisco/");
    await says(page, /^Live/);
    await trigger(page).focus();
    const card = await cardOf(page);
    await expect(card).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    await expect(trigger(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(card).toBeVisible();
    await expect(trigger(page)).toBeFocused();
  });

  test("alerts late, and no live service: the label and the page say so, and live data arriving moves nothing", async ({ page, browser }) => {
    await open(page, "/stations/san-francisco/", { ...VIEWS, "station/san-francisco": { ...station, alertsAsOf: iso(560), alertsStale: true } });
    await says(page, /^Live · \d+ s ago, alerts late$/);
    await expect(trigger(page)).toHaveAccessibleName("Live, alerts late. Where this data comes from");
    const y = (p: Page) => p.locator('[role="tabpanel"]:not([hidden])').evaluate((e) => e.getBoundingClientRect().top);
    const other = await (await browser.newContext({ viewport: SIZES[1], serviceWorkers: "block", reducedMotion: "reduce" })).newPage();
    await open(other, "/stations/san-francisco/", null);
    await says(other, /^Timetable$/);
    await expect(other.locator('[role="tabpanel"] li').first()).toBeVisible();
    await expect(other.getByText("From the published timetable.").first()).toBeVisible();
    expect(await y(other)).toBe(await y(page));
    await other.context().close();
  });
});

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  test("the label is words, not a button that does nothing", async ({ page }) => {
    for (const path of ["/stations/san-francisco/", "/ride/152/", "/map/"]) {
      await page.goto(path);
      await expect(page.getByText("Timetable", { exact: true }).filter({ has: page.locator("svg") }).first(), path).toBeVisible();
      await expect(trigger(page), path).toHaveCount(0);
    }
  });
});
