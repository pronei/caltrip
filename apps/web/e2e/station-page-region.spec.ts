// A station's page in a region under its own address (WP42): /sac/stations/<id>/ for each of SacRT's stations. Names,
// times and platforms are read from the region's files, never typed, so a newer feed doesn't fail them.
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import network from "@caltrip/data/generated/sac/network.json" with { type: "json" };
import { departuresOn, KINDS, nextBoard, ordinaryDay, type ScheduleFile } from "../src/stations/scheduled";

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const { stations, lines } = network.systems[0]!;
const dash = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const short = (name: string) => name.replace(/ Station$/, "");
const slug = (id: string) => id.slice(id.indexOf(":") + 1);
const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h! % 12 || 12}:${String(m).padStart(2, "0")} ${h! % 24 < 12 ? "AM" : "PM"}`; };
const BOTH = stations.find((s) => s.name === "16th Street Station")!, ONE = stations.find((s) => s.platforms?.length === 1)!;
const CLOSED = stations.find((s) => "noBoarding" in s);
const DAYS = { weekday: "Weekdays", saturday: "Saturdays", sunday: "Sundays" };

const file = async (page: Page, id: string) => (await (await page.request.get(`/sac/schedule/${id.replace(":", "-")}.json`)).json()) as ScheduleFile;
/** A station's page on a weekday evening inside the schedule, hydrated. */
async function open(page: Page, id: string, size = DESK) {
  const schedule = await file(page, id), day = ordinaryDay(schedule, "weekday", dash(network.about.weekday))!, now = new Date(`${day}T17:57:00-08:00`);
  await page.clock.setFixedTime(now);
  await page.setViewportSize(size);
  await page.goto(`/sac/stations/${slug(id)}/`);
  await expect(page.locator("main time").first()).toBeVisible({ timeout: 15_000 });
  return { schedule, now };
}

test("the build has a page for every station, each with its name as the heading", { tag: "@core" }, () => {
  const built = readdirSync(resolve(import.meta.dirname, "../dist/sac/stations"), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "pane").map((d) => d.name);
  expect(built.sort()).toEqual(stations.map((s) => slug(s.id)).sort());
  for (const b of built) expect(existsSync(resolve(import.meta.dirname, `../dist/sac/stations/${b}/index.html`)), b).toBe(true);
});

for (const size of [DESK, PHONE]) {
  for (const station of [BOTH, ONE]) {
    test(`at ${size.width}, ${station.name}: its lines, departures each way, whole day and platforms`, { tag: "@core" }, async ({ page }) => {
      const { schedule, now } = await open(page, station.id, size), main = page.locator("main");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(short(station.name));
      await expect(page).toHaveTitle(`Caltrip · ${short(station.name)} · Sacramento`);
      const mine = lines.filter((l) => l.stops.some((s) => s.station === station.id));
      const here = main.getByRole("list", { name: "Lines here" }).getByRole("listitem");
      await expect(here).toHaveCount(mine.length);
      for (const l of mine) await expect(here.filter({ hasText: l.name })).toHaveText(new RegExp(`^\\s*${l.name}\\s*.+ to .+$`));

      for (const { way, rows } of nextBoard(schedule, now, 3).ways) {
        const got = await main.getByRole("list", { name: `${way.label} to ${way.toward}`, exact: true }).getByRole("listitem").allInnerTexts();
        expect(got.map((t) => t.replace(/\s+/g, " ").trim().replace(/^(\d+) : (\d+) ?/, "$1:$2 ").replace(/ (in .*|Now)$/, ""))).toEqual(rows.map((r) => `${clock(r.departs)} to ${r.to}`));
      }
      for (const w of schedule.ways.filter((w) => schedule.ways.filter((x) => x.label === w.label).length === 1)) await expect(main.getByText(`${w.label} trains run only to ${w.toward} from here.`)).toBeVisible();
      await expect(main.getByText(/^From SacRT’s published schedule, .+ to .+ 20\d\d\.$/)).toBeVisible();
      await expect(main.getByText("Caltrip has no live data for SacRT yet, and no fares for it.").first()).toBeVisible();

      // The whole day: closed at first, and each kind of day has every departure its calendar has.
      for (const kind of KINDS) {
        const day = main.locator("details").filter({ has: page.getByText(DAYS[kind], { exact: true }) });
        await expect(day.locator("li").first()).toBeHidden();
        await day.locator("summary").click();
        const want = schedule.ways.flatMap((w) => departuresOn(schedule, w, ordinaryDay(schedule, kind, dash(schedule.feed.start))!).map((d) => clock(d.departs)));
        expect((await day.locator("li").allTextContents()).map((t) => t.replace(/ to .*/, ""))).toEqual(want);
      }

      const platforms = main.getByRole("region", { name: /^Platforms?$/ }).getByRole("listitem");
      await expect(platforms).toHaveCount(station.platforms!.length);
      for (const p of station.platforms!) await expect(platforms.filter({ hasText: p.name }).getByRole("link")).toHaveAttribute("href", `https://www.google.com/maps/search/?api=1&query=${p.lat!.toFixed(5)},${p.lon!.toFixed(5)}`);

      // Nothing that only Caltrain's stations have, and nothing live, made up or not there yet.
      for (const name of ["Connections", "At the station"]) await expect(main.getByRole("heading", { name })).toHaveCount(0);
      await expect(main.getByText(/Zone|ILLUSTRATIVE|No live data right now|Track \d|On time/)).toHaveCount(0);
      await expect(main.locator('a[href*="/map/"]:not([href^=http])')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

test("a station no one can board at has its page, and no departures", async ({ page }) => {
  test.skip(!CLOSED, "every station in this feed lets riders on");
  await page.goto(`/sac/stations/${slug(CLOSED!.id)}/`);
  await expect(page.getByText("Trains stop here without letting riders on or off, by the published schedule.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The whole day" })).toHaveCount(0);
  await expect(page.locator("astro-island")).toHaveCount(0);
});

test("a row is a link to the page and opens the pane on a plain click; the pane links to the page", { tag: "@core" }, async ({ page }) => {
  await page.goto("/sac/stations/");
  const row = page.locator(`[data-row$="|${BOTH.id}"] a`).first(), href = `/sac/stations/${slug(BOTH.id)}/`;
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await expect(row).toHaveAttribute("href", href);
  await row.click();
  const pane = page.getByRole("dialog", { name: short(BOTH.name), exact: true });
  await pane.getByRole("link", { name: "The whole day" }).click();
  await expect(page).toHaveURL(href);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(short(BOTH.name));
  await page.getByRole("link", { name: "Stations" }).first().click();
  await expect(page).toHaveURL(/\/sac\/stations\/?$/);
});

test("the last station page visited works offline", async ({ page, context }) => {
  await open(page, BOTH.id);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  const path = `/sac/stations/${slug(BOTH.id)}/`, times = `/sac/schedule/${BOTH.id.replace(":", "-")}.json`;
  await expect.poll(() => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat())).toEqual(expect.arrayContaining([path, times]));
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("main time").first()).toBeVisible();
  await context.setOffline(false);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe is clean, with a day open, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    for (const size of [DESK, PHONE]) {
      await open(page, BOTH.id, size);
      await page.locator("details summary").first().click();
      expect((await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  test("the whole day of each kind of day is there", async ({ page }) => {
    const schedule = await file(page, BOTH.id);
    await page.goto(`/sac/stations/${slug(BOTH.id)}/`);
    for (const kind of KINDS) {
      const day = page.locator("details").filter({ has: page.getByText(DAYS[kind], { exact: true }) });
      const want = schedule.ways.reduce((n, w) => n + departuresOn(schedule, w, ordinaryDay(schedule, kind, dash(schedule.feed.start))!).length, 0);
      await expect(day.locator("li")).toHaveCount(want);
      await expect(day.locator("li").last()).toBeVisible();
    }
    await expect(page.getByText("Loading departures…")).toBeHidden();
  });
});
