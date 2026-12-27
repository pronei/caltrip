// Each map page hydrates only its own mode (WP23, Task 7b): /map/ ships the Bay pane, /map/<station>/ the Area pane and
// /map/<station>/platforms the Station view, /map/lines/ the Lines diagram (WP30); the others load after hydration
// (src/baymap/modes.ts). A rider who
// reaches one before it has arrived sees the kit's Skeleton, then the content, and nothing moves while a page
// hydrates. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, LIVE, routeLive } from "./live";

// The site's service worker fetches the chunks once it controls the page, and page.route doesn't see its requests.
test.use({ serviceWorkers: "block" });

const shell = '[class*="_shell_"]';
const sheet = 'section[class*="_sheet_"]';
/** A mode's own chunk, named after its module (baymap/bay.tsx, lines/lines.tsx, area.tsx, station.tsx). */
const MODE_CHUNK = /\/_astro\/(bay|lines|area|station)\.[\w-]+\.js$/;
const views = (page: Page) => page.getByRole("navigation", { name: "Map views" });

/** The page, hydrated: the island has replaced its server render (Astro drops `ssr` when it has). */
async function hydrated(page: Page, path: string) {
  await page.clock.install({ time: EVENING });
  await routeLive(page);
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
}
/** And with MapLibre running, as map-chrome.spec.ts waits for it. */
async function open(page: Page, path: string) {
  await hydrated(page, path);
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
}

test("from the Bay, Station shows the platforms view", { tag: "@core" }, async ({ page }) => {
  await open(page, "/map/");
  await views(page).getByRole("link", { name: "Station", exact: true }).click();
  await expect(page).toHaveURL(/\/platforms\/$/);
  await expect(page.locator("[data-station-view]")).toBeVisible();
  await expect(page.locator(sheet).getByRole("heading", { name: /platforms$/, level: 2 })).toBeVisible();
});

test("from the Bay, snapping to a station shows its Area pane", { tag: "@core" }, async ({ page }) => {
  await open(page, "/map/");
  await page.locator(`${sheet} nav[data-stations]`).getByRole("link", { name: /^Millbrae/ }).click();
  await expect(page.locator(shell)).toHaveAttribute("data-snapped", "millbrae");
  await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeVisible();
  await expect(page.locator(sheet).getByRole("heading", { name: "Millbrae", level: 2 })).toBeVisible();
});

test("from a station's platforms page, Bay shows the map and the Bay pane", { tag: "@core" }, async ({ page }) => {
  await hydrated(page, "/map/millbrae/platforms/");
  await expect(page.locator("[data-station-view]")).toBeVisible();
  await views(page).getByRole("link", { name: "Bay", exact: true }).click();
  await expect(page).toHaveURL(/\/map\/$/);
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeVisible();
  await expect(page.locator(sheet).getByRole("heading", { name: "Trains on the Bay now", level: 2 })).toBeVisible();
  await expect(page.locator("[data-station-view]")).toHaveCount(0);
});

test("a mode asked for before it has loaded shows a skeleton, then the content", { tag: "@core" }, async ({ page }) => {
  // The Station view's chunk is held until the skeleton has been seen, as on a slow first connection.
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(/\/station\.[\w-]+\.js$/, async (r) => {
    await held;
    await r.continue();
  });
  await hydrated(page, "/map/");
  await views(page).getByRole("link", { name: "Station", exact: true }).click();
  await expect(page).toHaveURL(/\/platforms\/$/);
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toBeVisible();
  await expect(page.locator(sheet).getByRole("heading", { name: /platforms$/, level: 2 })).toBeVisible();
  await expect(page.locator("[data-station-view]")).toHaveCount(0);
  release();
  await expect(page.locator("[data-station-view]")).toBeVisible();
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Next departures" })).toBeVisible();
});

test("a mode that can't load says so, with the page that has it", { tag: "@core" }, async ({ page }) => {
  await page.route(/\/station\.[\w-]+\.js$/, (r) => r.abort());
  await hydrated(page, "/map/");
  await views(page).getByRole("link", { name: "Station", exact: true }).click();
  const link = page.locator(sheet).getByRole("link", { name: /platforms$/ });
  await expect(page.locator(sheet)).toContainText("couldn't load here");
  await expect(link).toHaveAttribute("href", /^\/map\/[a-z-]+\/platforms\/$/);
  // The link loads the page itself, server-rendered, rather than moving the map in place.
  await page.unroute(/\/station\.[\w-]+\.js$/);
  await link.click();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.locator("[data-station-view]")).toBeVisible();
});

// The same two for the other modes (#238): the Area a rider snaps to before its chunk has come, and the Bay reached from a
// station's page before its own (BayMap.tsx › ModeMissing). Each mode's chunk is `_astro/<mode>.<hash>.js`.
const chunk = (mode: "bay" | "area" | "station") => new RegExp(`/_astro/${mode}\\.[\\w-]+\\.js$`);

test("an Area snapped to before its chunk has loaded shows a skeleton, then the content", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(chunk("area"), async (r) => {
    await held;
    await r.continue();
  });
  await open(page, "/map/");
  await page.locator(`${sheet} nav[data-stations]`).getByRole("link", { name: /^Millbrae/ }).click();
  await expect(page.locator(shell)).toHaveAttribute("data-snapped", "millbrae");
  await expect(page).toHaveURL(/\/map\/millbrae\/$/);
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toBeVisible();
  // The sheet already says where it is; what isn't here yet is the Area's own lists.
  await expect(page.locator(sheet).getByRole("heading", { name: "Millbrae", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Caltrain from here" })).toHaveCount(0);
  release();
  await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeVisible();
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toHaveCount(0);
});

test("an Area that can't load says so, with the page that has it", async ({ page }) => {
  await page.route(chunk("area"), (r) => r.abort());
  await open(page, "/map/");
  await page.locator(`${sheet} nav[data-stations]`).getByRole("link", { name: /^Millbrae/ }).click();
  await expect(page.locator(shell)).toHaveAttribute("data-snapped", "millbrae");
  await expect(page.locator(sheet)).toContainText("Millbrae's trains and connections couldn't load here");
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toHaveCount(0);
  const link = page.locator(sheet).getByRole("link", { name: "Open Millbrae on the map" });
  await expect(link).toHaveAttribute("href", "/map/millbrae/");
  await expect(link).toHaveAttribute("data-load", "");
  // The link loads the page itself, whose server render has the Area, rather than moving the map in place.
  await page.unroute(chunk("area"));
  await link.click();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByRole("heading", { name: "Caltrain from here" })).toBeVisible();
});

test("the Bay reached from a station's page before its chunk has loaded shows a skeleton, then the content", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(chunk("bay"), async (r) => {
    await held;
    await r.continue();
  });
  await hydrated(page, "/map/millbrae/platforms/");
  await views(page).getByRole("link", { name: "Bay", exact: true }).click();
  await expect(page).toHaveURL(/\/map\/$/);
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toBeVisible();
  await expect(page.locator(sheet).getByRole("heading", { name: "Trains on the Bay now", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toHaveCount(0);
  release();
  await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeVisible();
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toHaveCount(0);
});

test("a Bay that can't load says so, with the page that has it", async ({ page }) => {
  await page.route(chunk("bay"), (r) => r.abort());
  await hydrated(page, "/map/millbrae/platforms/");
  await views(page).getByRole("link", { name: "Bay", exact: true }).click();
  await expect(page).toHaveURL(/\/map\/$/);
  await expect(page.locator(sheet)).toContainText("The Bay's trains and stations couldn't load here");
  await expect(page.locator(`${sheet} [aria-busy="true"]`)).toHaveCount(0);
  // The timetable loaded: the head doesn't say it is loading for ever.
  await expect(page.locator(sheet)).not.toContainText("Loading the timetable");
  const link = page.locator(sheet).getByRole("link", { name: "Open the Bay map" });
  await expect(link).toHaveAttribute("href", "/map/");
  await expect(link).toHaveAttribute("data-load", "");
  await page.unroute(chunk("bay"));
  await link.click();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByRole("heading", { name: "Caltrain trains now" })).toBeVisible();
});

/** Records every layout shift on the page, as a `layout-shift` PerformanceObserver sees it: how much, and what moved. */
async function observeShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: { v: number; what: string[] }[] };
    w.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Element }[] }[]) {
        if (!e.hadRecentInput) w.__shifts.push({ v: e.value, what: (e.sources ?? []).map((x) => x.node?.outerHTML?.slice(0, 80) ?? "?") });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`at ${size.width}, each page hydrates without a layout shift`, { tag: size.width === 390 ? "@core" : [] }, async ({ browser }) => {
    for (const path of ["/map/", "/map/lines/", "/map/millbrae/", "/map/millbrae/platforms/"]) {
      const ctx = await browser.newContext({ viewport: size, reducedMotion: "reduce", serviceWorkers: "block" });
      const page = await ctx.newPage();
      await observeShifts(page);
      // Hydration alone: the timetable, the network file and the live service never answer, so nothing the data
      // would change moves (an Area's connections, for one, stay a skeleton until the live service says otherwise).
      await page.route(/\/map\/(timetable|network)\.json$/, () => {});
      await page.route(`${LIVE}/**`, () => {});
      const modes = new Set<string>();
      page.on("response", (r) => {
        const m = MODE_CHUNK.exec(r.url());
        if (m && r.ok()) modes.add(m[1]);
      });
      await page.clock.install({ time: EVENING });
      await page.goto(path);
      await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
      // The modes this page didn't ship with have arrived (each is its own chunk, fetched after hydration).
      await expect.poll(() => modes.size).toBe(4);
      await page.waitForTimeout(500);
      const shifts = await page.evaluate(() => (window as unknown as { __shifts: { v: number; what: string[] }[] }).__shifts);
      expect(shifts.reduce((n, x) => n + x.v, 0), `${path} at ${size.width}: ${JSON.stringify(shifts)}`).toBe(0);
      await ctx.close();
    }
  });
}

/**
 * Every module a built page loads before any lazy import(): its islands' entries and what they import statically, as
 * scripts/script-size.mjs counts the first script.
 */
function firstScript(route: string): string[] {
  const dist = new URL("../dist/", import.meta.url);
  const html = readFileSync(new URL(`.${route}index.html`, dist), "utf8");
  const seen = new Set<string>();
  const stack = [...html.matchAll(/component-url="([^"]+)"/g)].map((m) => m[1]);
  while (stack.length) {
    const u = stack.pop()!;
    if (seen.has(u)) continue;
    seen.add(u);
    const text = readFileSync(new URL(`.${u}`, dist), "utf8");
    for (const m of text.matchAll(/(?:import|export)\s*(?:[\w*{}\s,$]+from\s*)?["'](\.\/[^"']+\.js)["']/g)) stack.push(new URL(m[1], `http://x${u}`).pathname);
  }
  return [...seen];
}

// The size the split won (Task 7b): each page's first script holds its own mode's chunk and none of the others'.
for (const [route, own] of [["/map/", "bay"], ["/map/lines/", "lines"], ["/map/palo-alto/", "area"], ["/map/palo-alto/platforms/", "station"]] as const) {
  test(`${route}'s first script holds the ${own} mode and no other`, () => {
    const modes = new Set(firstScript(route).flatMap((u) => MODE_CHUNK.exec(u)?.[1] ?? []));
    expect([...modes]).toEqual([own]);
  });
}

/** The first script's text: every module `firstScript` finds, joined. */
function firstScriptText(route: string): string {
  const dist = new URL("../dist/", import.meta.url);
  return firstScript(route).map((u) => readFileSync(new URL(`.${u}`, dist), "utf8")).join("\n");
}

// What each page's first script carries of the pane (#242). A literal from each part stands for it: the trains list's
// "switched off" line (pane/TrainsNow), the picked card's "no report" line (pane/Picked, which pane/Glance imports) and
// the kit's system chip (class chipName), which only the Area's "On the map" uses.
const TRAINS_LIST = "Caltrain is switched off.";
const PICKED_CARD = "No current report from this train.";
const CHIP = "chipName";

test("the Station page's first script carries none of the pane: no trains list, picked card, glance or chips", () => {
  const text = firstScriptText("/map/palo-alto/platforms/");
  for (const part of [TRAINS_LIST, PICKED_CARD, CHIP]) expect(text, part).not.toContain(part);
});

test("the Bay and Area pages' first scripts carry the trains list and the picked card they render", () => {
  for (const route of ["/map/", "/map/palo-alto/"]) {
    const text = firstScriptText(route);
    for (const part of [TRAINS_LIST, PICKED_CARD]) expect(text, `${route} ${part}`).toContain(part);
  }
});

// The line chips (pane/LineChips.tsx, with baymap/lineLabel.ts) load after hydration (WP32): a literal of theirs stands for them.
const LINE_CHIPS = "Ferry routes on the map";

test("the line chips and their labels are in no map page's first script", () => {
  for (const route of ["/map/", "/map/lines/", "/map/palo-alto/", "/map/palo-alto/platforms/"]) expect(firstScriptText(route), route).not.toContain(LINE_CHIPS);
});

// The Lines strip and a picked station's card (WP31, lines/LineStrip.tsx and lines/StationCard.tsx) ride in the Lines
// view's lazy part: a literal of each stands for it.
const STRIP = "No trains on this line right now";
const STATION_CARD = "That station isn’t on the diagram this week.";

test("the Lines strip and the station card are in no map page's first script", () => {
  for (const route of ["/map/", "/map/lines/", "/map/palo-alto/", "/map/palo-alto/platforms/"]) {
    const text = firstScriptText(route);
    for (const part of [STRIP, STATION_CARD]) expect(text, `${route} ${part}`).not.toContain(part);
  }
});

test("the system chips are in the Area's first script and not the Bay's", () => {
  expect(firstScriptText("/map/palo-alto/")).toContain(CHIP);
  expect(firstScriptText("/map/")).not.toContain(CHIP);
});
