// A card for any train (WP24, #205): resting the pointer on a train's dot or chip shows one card beside it, which
// follows the train and keeps clear of the pane, the controls and the map's edge; keyboard focus on a train's row shows
// the same card; a touch shows none, and the picked card carries the timeliness block. Build with PUBLIC_E2E=1
// PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The network view is the fixture's (fixtures/network.json, with the
// daytime recording's ferries) at its own moment; the history file below is made up for the test.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { NetworkView } from "@caltrip/data/live/browser";
import type { TrainHistoryFile } from "@caltrip/data/live/history";
import { LIVE, routeLive } from "./live";
import { AS_OF, withFerries } from "./fixtures/marks";
import ferries from "./fixtures/ferries.json" with { type: "json" };

/** Illustrative figures, invented for the test: 614 on time 4 of 5 days, 616 usually late and cancelled once. */
const span = (days: number, onTime: number, cancelled: number, medianLate: number | null) => ({ days, onTime, cancelled, medianLate });
const HISTORY: TrainHistoryFile = {
  asOf: new Date(AS_OF).toISOString(),
  source: "511",
  since: "2026-11-20",
  onTimeUnderMinutes: 6,
  trains: {
    "614": { d7: span(5, 4, 0, 2), d30: span(5, 4, 0, 2) },
    "616": { d7: span(6, 1, 1, 8), d30: span(6, 1, 1, 8) },
  },
};

const BART = "bart:1973133";
/** A BART train well between two stops at the fixture's moment: it moves on as the clock runs. */
const BART_MOVING = "bart:1973340";
const VTA = "vta:SC:4043092";
const MUNI = "muni:SF:12132629";
const FERRY = ferries.vehicles[0].id;

type Drawn = { id: string; system: string; at: [number, number] };
type W = Window & {
  __caltripTrains(): Drawn[];
  __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement; jumpTo(o: object): void; getCenter(): { lng: number; lat: number }; unproject(p: [number, number]): { lng: number; lat: number } };
};

/** The page at the fixture's moment, with the network view and (unless `history` is null) the history file. */
async function open(page: Page, path = "/map/", o: { history?: TrainHistoryFile | null; view?: NetworkView } = {}) {
  await page.clock.install({ time: AS_OF });
  await routeLive(page, { network: o.view ?? withFerries() });
  const asked: string[] = [];
  await page.route(`${LIVE}/history/trains`, (route) => {
    asked.push(route.request().url());
    return o.history === null
      ? route.fulfill({ status: 503, body: "test: no history" })
      : route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" }, contentType: "application/json", body: JSON.stringify(o.history ?? HISTORY) });
  });
  await page.goto(path);
  await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
  return asked;
}

/** Where a train was drawn on the last frame, on the page; once it is drawn. */
async function drawn(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = () => page.evaluate((id) => {
    const w = window as unknown as W;
    const d = w.__caltripTrains().find((t) => t.id === id);
    if (!d) return null;
    const box = w.__caltripMap.getContainer().getBoundingClientRect(), p = w.__caltripMap.project(d.at);
    return { x: box.left + p.x, y: box.top + p.y };
  }, id);
  await expect.poll(at, { timeout: 15_000 }).not.toBeNull();
  return (await at())!;
}

/** The map moved so a train sits at a point of the visible map (a fraction of its width and height: the frame). */
async function putAt(page: Page, id: string, fx: number, fy: number) {
  await drawn(page, id);
  await page.evaluate(([id, fx, fy]) => {
    const w = window as unknown as W;
    const m = w.__caltripMap, box = m.getContainer().getBoundingClientRect();
    const f = document.querySelector('[class*="_frame_"]')!.getBoundingClientRect();
    const train = w.__caltripTrains().find((t) => t.id === id)!;
    // The camera's centre moved by the train's offset from where it should be.
    const want = m.unproject([f.left - box.left + f.width * (fx as number), f.top - box.top + f.height * (fy as number)]), c = m.getCenter();
    m.jumpTo({ center: [c.lng + train.at[0] - want.lng, c.lat + train.at[1] - want.lat] });
  }, [id, fx, fy] as const);
  await page.waitForTimeout(200);
}

const card = (page: Page) => page.locator("[data-train-card]");
/** The span's sentence as the eye reads it (the screen reader's comma left out). */
const said = async (block: Locator) => ((await block.locator("[data-history] p").first().textContent()) ?? "").replace(" · , ", " · ");

/** The pointer on a train: its chip (Caltrain) or its dot. */
async function hover(page: Page, id: string) {
  if (/^\d+$/.test(id)) {
    const chip = page.locator(`button[data-train="${id}"]`);
    const box = (await chip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    const at = await drawn(page, id);
    await page.mouse.move(at.x, at.y);
  }
}

const rect = async (l: Locator) => (await l.boundingBox())!;
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe("a card for any train, at 1440 × 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("resting on Caltrain's chip shows its card, with how it has run, and doesn't pick it", { tag: "@core" }, async ({ page }) => {
    const asked = await open(page);
    expect(asked).toEqual([]); // fetched only when a card first shows
    await putAt(page, "614", 0.35, 0.5);
    await hover(page, "614");
    const c = card(page);
    await expect(c).toBeVisible();
    await expect(c).toContainText("614");
    await expect(c).toContainText(/(Northbound|Southbound) (Weekend Local|Local|Limited|Express)/);
    await expect(c).toContainText("Next");
    await expect.poll(() => said(c)).toBe("On time 4 of 5 days · typically 2 min late");
    await expect(c).toContainText("From 511’s predictions as Caltrip recorded them");
    expect(asked).toHaveLength(1);
    // Hover doesn't pick.
    expect(new URL(page.url()).searchParams.get("train")).toBeNull();
    await expect(page.locator("[data-badge]")).toHaveCount(0);
    // The 30 days: the record began Nov 20, so it says since when.
    // The card is hidden from assistive tech (its row says it all), so its 7 / 30 is found by its text: the pointer's.
    await c.locator("button", { hasText: "30 days" }).click();
    await expect.poll(() => said(c)).toBe("Since Nov 20: On time 4 of 5 days · typically 2 min late");
    // Leaving the train and the card: gone.
    await page.mouse.move(5, 450);
    await expect(c).toHaveCount(0);
    // A click picks, as before; the file isn't fetched again.
    await page.locator('button[data-train="614"]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe("614");
    expect(asked).toHaveLength(1);
  });

  for (const [id, system, title] of [[BART, "bart", /^BART/], [VTA, "vta", /^VTA/], [MUNI, "muni", /^Muni/], [FERRY, "ferry", /^Ferr/]] as const) {
    test(`a ${system} train's card has its live details and no history`, async ({ page }) => {
      await open(page);
      if (system === "ferry") await page.getByRole("switch", { name: "Ferries on the map" }).click();
      // Caltrain's chips lie over the dots where the lines meet: off, so the pointer reaches the dot.
      await page.getByRole("switch", { name: "Caltrain on the map" }).click();
      await drawn(page, id);
      await putAt(page, id, 0.35, 0.5);
      await hover(page, id);
      const c = card(page);
      await expect(c).toBeVisible();
      await expect(c.locator("p").first()).toHaveText(title);
      await expect(c).toContainText(/kept for Caltrain/);
      await expect(c.locator("[data-timeliness]")).toHaveCount(0);
    });
  }

  test("there is only ever one card, and it goes from train to train", async ({ page }) => {
    await open(page);
    await putAt(page, "614", 0.35, 0.5);
    await hover(page, "614");
    await expect(card(page)).toContainText("614");
    // Straight to a BART dot the pointer can reach (on the map, not under the card or a chip), without leaving first.
    const box = await rect(card(page));
    const to = await page.evaluate((box) => {
      const w = window as unknown as W;
      const m = w.__caltripMap, r = m.getContainer().getBoundingClientRect(), f = document.querySelector('[class*="_frame_"]')!.getBoundingClientRect();
      for (const t of w.__caltripTrains().filter((t) => t.system === "bart")) {
        const p = m.project(t.at), x = r.left + p.x, y = r.top + p.y;
        const inCard = x > box.x - 30 && x < box.x + box.width + 30 && y > box.y - 30 && y < box.y + box.height + 30;
        if (inCard || x < f.left + 40 || x > f.right - 40 || y < f.top + 40 || y > f.bottom - 40) continue;
        if (document.elementFromPoint(x, y)?.tagName === "CANVAS") return { id: t.id, x, y };
      }
      return null;
    }, box);
    expect(to, "a BART dot in reach").not.toBeNull();
    await page.mouse.move(to!.x, to!.y, { steps: 4 });
    await expect(card(page)).toContainText("BART");
    await expect(card(page)).toHaveCount(1);
  });

  test("the card never covers the pane or a control, with the train near each edge", async ({ page }) => {
    await open(page);
    const avoid = page.locator('#map-pane [class*="_sheet_"], [class*="_column_"], [class*="_paneButton_"], [class*="_shortcuts_"], [class*="_topbar_"], [class*="_attribution_"]');
    const map = await rect(page.locator('[class*="_frame_"]'));
    for (const [fx, fy] of [[0.1, 0.12], [0.62, 0.14], [0.66, 0.5], [0.7, 0.9], [0.4, 0.93], [0.05, 0.9]]) {
      await putAt(page, "614", fx, fy);
      await hover(page, "614");
      const c = card(page);
      await expect(c).toBeVisible();
      await page.waitForTimeout(400); // past any Glide
      const r = await rect(c);
      for (const a of await avoid.all()) {
        if (!(await a.isVisible())) continue;
        expect(overlaps(r, await rect(a)), `card at ${fx},${fy} covers ${await a.getAttribute("class")}`).toBe(false);
      }
      expect(r.x).toBeGreaterThanOrEqual(map.x);
      expect(r.x + r.width).toBeLessThanOrEqual(map.x + map.width);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.y + r.height).toBeLessThanOrEqual(900);
      // Never over its own train.
      const at = await drawn(page, "614");
      expect(at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height).toBe(false);
      await page.mouse.move(5, 450);
      await expect(card(page)).toHaveCount(0);
    }
  });

  test("the card follows its train as it moves", async ({ page }) => {
    // Trains move between reports only without reduced motion.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page);
    await page.getByRole("switch", { name: "Caltrain on the map" }).click();
    await putAt(page, BART_MOVING, 0.35, 0.5);
    await hover(page, BART_MOVING);
    await expect(card(page)).toBeVisible();
    // The pointer stays on the card while the train moves on (the map's clock runs on).
    const c0 = await rect(card(page));
    await page.mouse.move(c0.x + c0.width / 2, c0.y + 20);
    const gap = async () => {
      const at = await drawn(page, BART_MOVING), r = await rect(card(page));
      return Math.min(Math.abs(r.x - at.x), Math.abs(r.x + r.width - at.x));
    };
    const before = await drawn(page, BART_MOVING);
    await page.clock.runFor(60_000);
    await expect.poll(async () => {
      const at = await drawn(page, BART_MOVING);
      return Math.hypot(at.x - before.x, at.y - before.y);
    }).toBeGreaterThan(2);
    await expect.poll(gap).toBeCloseTo(16, 0);
    await expect(card(page)).toHaveCount(1);
  });

  test("keyboard focus on a train's row shows its card; Escape hides it; its label says how it has run", { tag: "@core" }, async ({ page }) => {
    await open(page);
    const row = page.locator('button[data-train-row="614"]');
    await row.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(row).toBeFocused();
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText("614");
    await expect(row.locator("[data-said]")).toContainText("How it has run, last 7 days: on time 4 of 5 days, typically 2 minutes late.");
    // The card is hidden from a screen reader: the row says it all.
    await expect(page.locator("[data-train-card]").locator("xpath=ancestor-or-self::*[@aria-hidden='true']")).not.toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
    await expect(row).toBeFocused();
  });

  test("with reduced motion the card neither Arrives nor Glides", async ({ page }) => {
    await open(page);
    await putAt(page, "614", 0.35, 0.5);
    await hover(page, "614");
    await expect(card(page)).toBeVisible();
    expect(await card(page).evaluate((el) => el.getAnimations().length)).toBe(0);
  });

  test("the picked card has the block, and its 7 / 30 is the keyboard's", async ({ page }) => {
    await open(page, "/map/?train=616");
    const block = page.locator("#map-pane [data-timeliness]");
    await expect(block).toBeVisible();
    await expect.poll(() => said(block)).toBe("On time 1 of 5 days · typically 8 min late");
    await expect(block).toContainText("Cancelled once in these 7 days");
    const thirty = block.getByRole("tab", { name: "30 days" });
    await block.getByRole("tab", { name: "7 days" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(thirty).toHaveAttribute("aria-selected", "true");
    await expect(block).toContainText("Cancelled once since Nov 20");
  });

  test("without the history file the card and the block say so, and the rest still shows", async ({ page }) => {
    await open(page, "/map/?train=614", { history: null });
    await expect(page.locator("#map-pane [data-timeliness] [data-history]")).toHaveText("How it has run isn’t available right now.");
    // Nothing is said to come from 511's predictions when no figure is shown.
    await expect(page.locator("#map-pane [data-timeliness]")).not.toContainText("From 511’s predictions");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`axe is clean with a card showing and the block in the picked card, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await open(page, "/map/?train=616");
      await expect(page.locator("#map-pane [data-timeliness]")).toBeVisible();
      await putAt(page, "614", 0.35, 0.5);
      await hover(page, "614");
      await expect(card(page)).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});

test.describe("on a phone, at 390 × 844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a tap picks and shows no card; the picked card has the block", async ({ page }) => {
    await open(page);
    await putAt(page, "614", 0.5, 0.3);
    const chip = page.locator('button[data-train="614"]');
    const box = (await chip.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => new URL(page.url()).searchParams.get("train")).toBe("614");
    await page.waitForTimeout(400);
    await expect(card(page)).toHaveCount(0);
    await expect.poll(() => said(page.locator("#map-pane [data-timeliness]").first())).toBe("On time 4 of 5 days · typically 2 min late");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`axe is clean with the block in the picked card, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await open(page, "/map/?train=616");
      await expect(page.locator("#map-pane [data-timeliness]").first()).toBeAttached();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});
