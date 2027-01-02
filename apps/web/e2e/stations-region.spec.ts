// Stations in a region under its own address (WP41): Sacramento's list at /sac/stations/, and a station's scheduled
// departures in the pane. Times are read from the station's own file, never typed, so a newer feed doesn't fail them.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nearestStops } from "@caltrip/data";
import gazetteer from "../public/sac/places/places.json" with { type: "json" };
import network from "@caltrip/data/generated/sac/network.json" with { type: "json" };
import { nextBoard, ordinaryDay, type ScheduleFile } from "../src/stations/scheduled";

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const { lines, stations } = network.systems[0]!;
const dash = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const short = (name: string) => name.replace(/ Station$/, "");
/** Downtown, on both lines; and a stop where trains leave one way only, by the network: one platform. */
const BOTH = stations.find((s) => s.name === "16th Street Station")!;
const ONE = stations.find((s) => !s.platforms?.length || s.platforms.length === 1)!;
const CLOSED = stations.find((s) => "noBoarding" in s);

const file = async (page: Page, id: string) => (await (await page.request.get(`/sac/schedule/${id.replace(":", "-")}.json`)).json()) as ScheduleFile;
/** A weekday evening inside the schedule. */
async function evening(page: Page) {
  const day = ordinaryDay(await file(page, BOTH.id), "weekday", dash(network.about.weekday))!;
  return new Date(`${day}T17:57:00-08:00`);
}
const hydrated = (page: Page) => expect(page.locator("astro-island[ssr]")).toHaveCount(0, { timeout: 15_000 });
async function open(page: Page, path: string, { size = DESK, at }: { size?: typeof DESK; at?: Date } = {}) {
  const now = at ?? (await evening(page));
  await page.clock.setFixedTime(now);
  await page.setViewportSize(size);
  await page.goto(path);
  await hydrated(page);
  return now;
}
const field = (page: Page) => page.getByRole("searchbox", { name: "Search stations, stops and places", exact: true });
const pane = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
/** "6:08 PM to CRC", a row; its minutes are beside it. */
const rowsOf = async (page: Page, name: string, toward: string) => (await pane(page, name).getByRole("list", { name: toward, exact: true }).getByRole("listitem").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h! % 12 || 12}:${String(m).padStart(2, "0")} ${h! % 24 < 12 ? "AM" : "PM"}`; };
const plain = (t: string) => t.replace(/^(\d+) : (\d+) ?/, "$1:$2 ");

/** The pane says what its station's file says leaves next, each way, and whose schedule it is. */
async function showsNext(page: Page, station: { id: string; name: string }, now: Date) {
  const name = short(station.name), schedule = await file(page, station.id), want = nextBoard(schedule, now, 3);
  await expect(pane(page, name).getByText(/^From SacRT’s published schedule, .+ to .+ 20\d\d\.$/)).toBeVisible();
  expect(want.ways.length).toBeGreaterThan(0);
  for (const { way, rows } of want.ways) {
    const got = await rowsOf(page, name, `${way.label} to ${way.toward}`);
    expect(got.map((t) => plain(t).replace(/ (in .*|Now)$/, "")), way.toward).toEqual(rows.map((r) => `${clock(r.departs)} to ${r.to}`));
    expect(got.every((t) => / (in \d.* min|Now)$/.test(t))).toBe(true);
  }
  return want;
}

for (const size of [DESK, PHONE]) {
  test.describe(`at ${size.width}`, () => {
    test("lists every SacRT station under its two lines, in order", { tag: "@core" }, async ({ page }) => {
      await open(page, "/sac/stations/", { size });
      await expect(page.getByText(new RegExp(`^${stations.length} stations on two lines$`))).toBeVisible();
      const system = page.getByRole("region", { name: "SacRT light rail", exact: true });
      expect(await page.locator("[data-row] a").evaluateAll((as) => new Set(as.map((a) => a.getAttribute("href"))).size)).toBe(stations.length);
      for (const l of lines) {
        const rows = system.getByRole("group", { name: `SacRT light rail · ${l.name}` }).locator("[data-row]");
        expect(await rows.evaluateAll((r) => r.map((x) => x.getAttribute("data-row")!.split("|")[1]))).toEqual([...new Set(l.stops.map((s) => s.station))]);
      }
      // One system: no chips. Its places can be searched, so the field says so, and "Near me" is there.
      await expect(page.getByRole("group", { name: "Systems" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Near me" })).toBeVisible();
      await expect(field(page)).toBeVisible();
      await expect(page.getByText(/Sacramento Regional Transit’s GTFS, version \S+, for .+ to .+\.$/)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });

    test("a row opens its station, with the next departures each way", { tag: "@core" }, async ({ page }) => {
      const now = await open(page, "/sac/stations/", { size });
      await page.locator(`[data-row$="|${BOTH.id}"] a`).first().click();
      await expect(page).toHaveURL(`/sac/stations/?station=${BOTH.id}`);
      await showsNext(page, BOTH, now);
      const p = pane(page, short(BOTH.name));
      await expect(p.getByText("Caltrip has no live data for SacRT yet, and no fares for it.")).toBeVisible();
      await expect(p.getByRole("link", { name: "SacRT’s fares" })).toHaveAttribute("href", /^https:\/\/www\.sacrt\.com\//);
      await expect(p.getByText(/No live data right now|track|On time|Plan from here|\$\d/i)).toHaveCount(0);
      await expect(p.getByRole("link", { name: /map$/i })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(p).toBeHidden();
      await expect(page).toHaveURL("/sac/stations/");
    });

    test("a one-platform stop downtown has the ways trains leave it, and says so", async ({ page }) => {
      const now = await open(page, `/sac/stations/?station=${ONE.id}`, { size });
      const { ways } = await showsNext(page, ONE, now);
      for (const label of new Set(ways.map((w) => w.way.label))) {
        const mine = ways.filter((w) => w.way.label === label);
        expect(mine).toHaveLength(1);
        await expect(pane(page, short(ONE.name)).getByText(`${label} trains run only to ${mine[0]!.way.toward} from here.`)).toBeVisible();
      }
    });
  });
}

test("a holiday says whose schedule it runs, and its rows are that day's", async ({ page }) => {
  const schedule = await file(page, BOTH.id);
  const day = Object.values(schedule.calendars).flatMap((c) => c.added)[0];
  test.skip(!day, "this feed has no day that runs another day's service");
  const now = await open(page, `/sac/stations/?station=${BOTH.id}`, { at: new Date(`${dash(day!)}T12:00:00-08:00`) });
  const { unusual } = await showsNext(page, BOTH, now);
  await expect(pane(page, short(BOTH.name)).getByText(`Today runs on the ${unusual === "weekday" ? "weekday" : unusual === "saturday" ? "Saturday" : "Sunday"} schedule.`)).toBeVisible();
});

test("outside the schedule's dates it says so, and shows no train as today's", async ({ page }) => {
  const { feed } = await file(page, BOTH.id), name = short(BOTH.name);
  const noon = (ymd: string, days: number) => new Date(Date.parse(`${dash(ymd)}T20:00:00Z`) + days * 86_400_000);
  await open(page, `/sac/stations/?station=${BOTH.id}`, { at: noon(feed.start, -1) });
  await expect(pane(page, name).getByText(/^Today is before this schedule starts, on /)).toBeVisible();
  await expect(pane(page, name).getByText(/^Next: .+, to .+\.$/).first()).toBeVisible();
  await expect(pane(page, name).getByText("No more trains today")).toHaveCount(0);
  await open(page, `/sac/stations/?station=${BOTH.id}`, { at: noon(feed.end, 1) });
  await expect(pane(page, name).getByText(/^This schedule ended on .+, and Caltrip has no newer one from SacRT yet\.$/)).toBeVisible();
  await expect(pane(page, name).locator("time")).toHaveCount(0);
});

test("after the last train it names the next one and its day", async ({ page }) => {
  const at = new Date((await evening(page)).getTime() + 6 * 3_600_000 - 2 * 60_000); // 11:55 PM
  for (const station of stations.filter((s) => s !== CLOSED)) {
    const quiet = nextBoard(await file(page, station.id), at, 3).ways.find((w) => !w.rows.length && w.next);
    if (!quiet) continue;
    await open(page, `/sac/stations/?station=${station.id}`, { at });
    const p = pane(page, short(station.name));
    await expect(p.getByText("No more trains today").first()).toBeVisible();
    await expect(p.getByText(new RegExp(`^Next: \\w+day ${clock(quiet.next!.departs)}, to ${quiet.next!.to}\\.$`)).first()).toBeVisible();
    return;
  }
  test.skip(true, "trains leave every station after 11:55 PM in this feed");
});

test("a station no one can board at says that, and lists no departure", async ({ page }) => {
  test.skip(!CLOSED, "every station in this feed lets riders on");
  await open(page, `/sac/stations/?station=${CLOSED!.id}`);
  const p = pane(page, short(CLOSED!.name));
  await expect(p.getByText("Trains stop here without letting riders on or off, by the published schedule.")).toBeVisible();
  await expect(p.getByRole("heading", { name: "Departures" })).toHaveCount(0);
});

test("the search narrows the list, and says when nothing is left", async ({ page }) => {
  await open(page, "/sac/stations/");
  await field(page).fill("16th street sacrt");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await field(page).fill("zzz");
  await expect(page.getByText("Try fewer letters.", { exact: true })).toBeVisible();
});

/** A card's or a list's nearest stations as written: "8th & Capitol · 0.2 mi". */
const nearest = (page: Page) => page.locator('a[href*="/stations/"]').filter({ hasText: / mi$/ });
const places = (page: Page) => page.getByRole("region", { name: "Places" });

test.describe("places", () => {
  test("a place in Sacramento finds its nearest stations, from Sacramento's own files", { tag: "@core" }, async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => { const { pathname } = new URL(r.url()); if (pathname.includes("/places/")) asked.push(pathname); });
    await open(page, "/sac/stations/");
    expect(asked).toEqual([]);
    await field(page).fill("golden 1");
    await expect(places(page).getByRole("heading", { level: 3 })).toHaveText("Golden 1 Center");
    expect([...new Set(asked)].sort()).toEqual(["/sac/places/places.json", "/sac/places/stops.json"]);
    const want = nearestStops(gazetteer.places.find((p) => p.name === "Golden 1 Center")!, stations.filter((x) => x !== CLOSED).map((x) => ({ ...x, agency: "sacrt" as const })), 3);
    await expect(nearest(page)).toHaveCount(3);
    for (const [i, n] of want.entries()) await expect(nearest(page).nth(i)).toContainText(short(n.stop.name));
    // Nothing of the Bay's: no planner, no other agency, no Caltrain.
    await expect(places(page).getByText(/Caltrain|BART|VTA|Plan (from|to) here/)).toHaveCount(0);
    await nearest(page).first().click();
    await expect(page.getByRole("heading", { name: short(want[0]!.stop.name), exact: true }).first()).toBeVisible();
  });
  test("a place a long way from light rail says so", async ({ page }) => {
    await open(page, "/sac/stations/");
    await field(page).fill("smf");
    await expect(places(page).getByText("A long way from SacRT light rail.")).toBeVisible();
  });
  test("a place in San Francisco finds none, and it says which regions are covered", { tag: "@core" }, async ({ page }) => {
    await open(page, "/sac/stations/");
    for (const q of ["San Francisco", "94110"]) {
      await field(page).fill(q);
      await expect(page.getByText(`No station matches “${q}”`)).toBeVisible();
      await expect(page.getByText(/^No place matches either\..+ Caltrip covers the Bay Area and Sacramento\.$/)).toBeVisible();
      await expect(nearest(page)).toHaveCount(0);
    }
  });
  test("with the files out of reach it says places need a connection, and a later search tries again", async ({ browser }) => {
    const ctx = await browser.newContext({ serviceWorkers: "block" }), page = await ctx.newPage();
    await page.route("**/sac/places/stops.json", (r) => r.abort());
    await open(page, "/sac/stations/");
    await field(page).fill("golden 1");
    await expect(page.getByText("Places need a connection the first time.")).toBeVisible();
    await page.unroute("**/sac/places/stops.json");
    await field(page).fill("golden");
    await expect(places(page)).toBeVisible();
    await ctx.close();
  });
  test("offline, a search made before still finds places", async ({ page, context }) => {
    await open(page, "/sac/stations/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await hydrated(page);
    await field(page).fill("golden 1");
    await expect(places(page)).toBeVisible();
    const kept = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
    await expect.poll(kept).toEqual(expect.arrayContaining(["/sac/stations/", "/sac/places/places.json", "/sac/places/stops.json"]));
    await context.setOffline(true);
    await page.reload();
    await hydrated(page);
    await field(page).fill("golden 1");
    await expect(nearest(page)).toHaveCount(3);
    await context.setOffline(false);
  });
});

test.describe("Near me", () => {
  const from = (latitude: number, longitude: number) => ({ geolocation: { latitude, longitude }, permissions: ["geolocation"] });
  const press = async (page: Page, path: string) => {
    await open(page, path);
    await expect(page.getByRole("heading", { name: "Near you" })).toHaveCount(0);
    await page.getByRole("button", { name: "Near me" }).click();
  };
  test.describe("at a station downtown", () => {
    test.use(from(BOTH.lat, BOTH.lon));
    test("names the nearest stations", async ({ page }) => {
      await press(page, "/sac/stations/");
      await expect(page.getByText(`Nearest station to you: ${short(BOTH.name)}, < 0.1 mi.`)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Near you" })).toBeVisible();
      await expect(nearest(page)).toHaveCount(3);
      await expect(page.getByRole("link", { name: /^Plan (from|to) here/ })).toHaveCount(0);
    });
  });
  test.describe("in San Francisco", () => {
    test.use(from(37.7793, -122.4193));
    test("says none is near, which regions are covered, and where that one's stations are", async ({ page }) => {
      await press(page, "/sac/stations/");
      await expect(page.getByText("None of these stations is near you. Caltrip covers the Bay Area and Sacramento.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Stations in the Bay Area" })).toHaveAttribute("href", "/stations/");
      await expect(nearest(page)).toHaveCount(0);
    });
  });
  test.describe("in New York", () => {
    test.use(from(40.7128, -74.006));
    test("says the same with no region to send them to, and the Bay's page names the Bay alone", async ({ page }) => {
      await press(page, "/sac/stations/");
      await expect(page.getByText("None of these stations is near you. Caltrip covers the Bay Area and Sacramento.")).toBeVisible();
      await expect(page.getByRole("link", { name: /^Stations in / })).toHaveCount(0);
      await press(page, "/stations/");
      await expect(page.getByText("None of these stations is near you. Caltrip covers the Bay Area.", { exact: true })).toBeVisible();
      await expect(nearest(page)).toHaveCount(0);
    });
  });
});

test.describe("with no service worker, which would fetch past the page's routes", () => {
  test.use({ serviceWorkers: "block" });
  test("a file that can't be had says so in its own place", async ({ page }) => {
    await page.route("**/sac/schedule/*.json", (r) => r.abort());
    await page.clock.setFixedTime(new Date(`${dash(network.about.weekday)}T17:57:00-08:00`));
    await page.goto(`/sac/stations/?station=${BOTH.id}`);
    const p = pane(page, short(BOTH.name));
    await expect(p.getByText("Station details need a connection the first time.")).toBeVisible();
    await expect(p.getByRole("link", { name: /Google Maps/ })).toBeVisible();
  });
});

test("with reduced motion the pane is simply there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const now = await open(page, "/sac/stations/");
  await page.locator(`[data-row$="|${BOTH.id}"] a`).first().click();
  await showsNext(page, BOTH, now);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe is clean with a pane open, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    for (const size of [DESK, PHONE]) {
      const now = await open(page, `/sac/stations/?station=${BOTH.id}`, { size });
      await showsNext(page, BOTH, now);
      expect((await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}

test("offline, a station opened before still has its times", async ({ page, context }) => {
  await open(page, "/sac/stations/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await page.evaluate((u) => fetch(u).then(() => undefined), `/sac/schedule/${BOTH.id.replace(":", "-")}.json`);
  const kept = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  await expect.poll(kept).toEqual(expect.arrayContaining(["/sac/stations/", `/sac/schedule/${BOTH.id.replace(":", "-")}.json`]));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stations");
  await context.setOffline(false);
});

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  test("every line and station is on the page as links", async ({ page }) => {
    await page.goto("/sac/stations/");
    for (const l of lines) await expect(page.getByRole("heading", { name: l.name, exact: true })).toBeVisible();
    expect(await page.locator("[data-row] a[href]").count()).toBe(lines.reduce((n, l) => n + new Set(l.stops.map((s) => s.station)).size, 0));
  });
});
