// The station pane (WP38): a row on Stations opens its station over a scrim, and its address, focus, sections and photo.
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const OFFLINE = "Station details need a connection the first time.";

async function open(page: Page, path = "/stations/", size = DESK, views: Record<string, unknown> = {}) {
  await page.clock.setFixedTime(EVENING);
  await routeLive(page, views);
  await page.setViewportSize(size);
  await page.goto(path);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0, { timeout: 15_000 });
}
/** A station's row in its system's first group. */
const row = (page: Page, id: string) => page.locator(`[data-row$="|${id}"] a`).first();
const pane = (page: Page, name?: string) => page.getByRole("dialog", name ? { name, exact: true } : {});
const scrim = (page: Page) => page.locator("[data-sheet-scrim]");
const station = (page: Page) => new URL(page.url()).searchParams.get("station");
const focusInside = (page: Page) => page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")));
/** Open and filled: its file is in. */
async function ready(page: Page, name: string) {
  await expect(pane(page, name)).toBeVisible();
  await expect(pane(page).getByRole("heading", { name: "Find it" })).toBeVisible();
}

test.describe("opening and closing", () => {
  test("a row opens its station from the right, over a scrim, and the address says so", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    const box = (await pane(page).boundingBox())!;
    expect(box.width).toBe(480);
    expect(box.x + box.width).toBe(1440);
    expect(box.height).toBe(900);
    expect(await page.evaluate(() => document.elementFromPoint(300, 500)?.hasAttribute("data-sheet-scrim"))).toBe(true);
    expect(await page.evaluate(() => document.elementFromPoint(300, 30)?.hasAttribute("data-sheet-scrim")), "the header is covered too").toBe(true);
    expect(station(page)).toBe("millbrae");
    await expect(pane(page).getByRole("heading", { level: 2, name: "Millbrae" })).toBeVisible();
    await expect(pane(page)).toContainText("Zone 2");
    expect(await focusInside(page)).toBe(true);
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      expect(await focusInside(page), `Tab ${i + 1}`).toBe(true);
    }
  });

  test("Close, Escape, the scrim and Back each close it and give focus back to the row", async ({ page }) => {
    await open(page);
    const ways: [string, () => Promise<unknown>][] = [
      ["Close", () => pane(page).getByRole("button", { name: "Close" }).click()],
      ["Escape", () => page.keyboard.press("Escape")],
      ["the scrim", () => page.mouse.click(300, 500)],
      ["Back", () => page.goBack()],
    ];
    const entries = await page.evaluate(() => history.length);
    for (const [name, close] of ways) {
      await row(page, "millbrae").click();
      await ready(page, "Millbrae");
      await close();
      await expect(pane(page), name).toHaveCount(0);
      await expect(scrim(page), name).toHaveCount(0);
      await expect.poll(() => station(page), name).toBeNull();
      await expect(row(page, "millbrae"), name).toBeFocused();
    }
    expect(await page.evaluate(() => history.length), "no entries pile up").toBe(entries + 1);
  });

  test("two presses of Close leave Stations open", async ({ page }) => {
    await page.goto("/alerts/");
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await pane(page).getByRole("button", { name: "Close" }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
    await expect(pane(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname).toBe("/stations/");
  });

  test("Forward opens it again", async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await page.goBack();
    await expect(pane(page)).toHaveCount(0);
    await page.goForward();
    await ready(page, "Millbrae");
  });

  test("opened at its address it is open, and Close leaves /stations/", async ({ page }) => {
    await page.goto("/alerts/");
    await open(page, "/stations/?station=millbrae");
    await ready(page, "Millbrae");
    expect(await focusInside(page)).toBe(true);
    await pane(page).getByRole("button", { name: "Close" }).click();
    await expect(pane(page)).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe("/stations/");
    await expect(row(page, "millbrae")).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/alerts\/$/);
  });

  test("an address that names no station opens nothing and is put right", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const bad of ["millbra", "bart:", ""]) {
      await open(page, `/stations/?station=${bad}`);
      await expect.poll(() => new URL(page.url()).search, bad).toBe("");
      await expect(pane(page)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test("a modified or middle click follows the link", async ({ page, context }) => {
    await open(page);
    for (const how of [{ modifiers: ["ControlOrMeta" as const] }, { button: "middle" as const }]) {
      const opened = context.waitForEvent("page");
      await row(page, "millbrae").click(how);
      const other = await opened;
      await expect(other).toHaveURL(/\/stations\/millbrae\/$/);
      await other.close();
      await expect(pane(page)).toHaveCount(0);
      expect(station(page)).toBeNull();
    }
  });

  test("the page behind holds still, and is where it was after", async ({ page }) => {
    await open(page);
    await row(page, "gilroy").scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy(0, 200));
    const at = await page.evaluate(() => scrollY);
    await row(page, "gilroy").click();
    await ready(page, "Gilroy");
    await page.mouse.move(300, 500);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => scrollY)).toBe(at);
    await page.keyboard.press("Escape");
    await expect(pane(page)).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(at);
  });
});

test.describe("its two forms", () => {
  test("at 390 it is a full-height sheet", async ({ page }) => {
    await open(page, "/stations/", PHONE);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    const box = (await pane(page).boundingBox())!;
    expect(box.width).toBe(390);
    expect(box.height).toBeGreaterThan(780);
    expect(box.y + box.height).toBe(844);
    const x = (await pane(page).getByRole("button", { name: "Close" }).boundingBox())!;
    expect(Math.min(x.width, x.height)).toBeGreaterThanOrEqual(44);
    expect(await pane(page).evaluate((d) => [...d.querySelectorAll("*")].every((el) => el.scrollWidth <= el.clientWidth + 1 || getComputedStyle(el).overflowX !== "auto"))).toBe(true);
  });

  test("turned across 900px it stays open", async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await page.setViewportSize({ width: 800, height: 1100 });
    await expect(pane(page, "Millbrae")).toBeVisible();
    expect((await pane(page).boundingBox())!.width).toBe(800);
    expect(await focusInside(page)).toBe(true);
  });
});

test.describe("when it can't load", () => {
  // The worker may have kept what these take away.
  test.use({ serviceWorkers: "block" });
  test("its file: it says so and offers the link, and tries again when opened again", async ({ page }) => {
    await open(page);
    await page.route("**/stations/pane/**", (r) => r.abort());
    await row(page, "millbrae").click();
    await expect(pane(page, "Millbrae")).toContainText(OFFLINE);
    await expect(pane(page).getByRole("heading", { level: 2, name: "Millbrae" })).toBeVisible();
    await expect(pane(page)).toContainText("Caltrain");
    await expect(pane(page).locator('a[href="/stations/millbrae/"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pane(page)).toHaveCount(0);
    await page.unroute("**/stations/pane/**");
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await expect(pane(page)).not.toContainText(OFFLINE);
  });

  test("its code: the row is the link it always was", async ({ page }) => {
    await open(page);
    await page.route("**/_astro/StationPane*.js", (r) => r.abort());
    await row(page, "millbrae").click();
    await expect(page).toHaveURL(/\/stations\/millbrae\/$/);
  });
});

test.describe("motion", () => {
  const moving = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest("[role=dialog], [data-sheet-scrim]")).length);
  test("with reduced motion it is simply there", async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await pane(page).waitFor();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await moving(page)).toBe(0);
  });
  test.describe("full", () => {
    test.use({ contextOptions: { reducedMotion: "no-preference" } });
    test("the pane and its scrim arrive together and leave together", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await open(page);
      await row(page, "gilroy").hover();
      const seen = page.evaluate(() => new Promise<string[]>((done) => {
        const names = new Set<string>();
        document.addEventListener("animationstart", (e) => { if ((e.target as Element).matches("[role=dialog], [data-sheet-scrim]")) names.add(`${(e.target as Element).matches("[role=dialog]") ? "pane" : "scrim"} ${e.animationName}`); if (names.size === 4) done([...names].sort()); });
      }));
      await row(page, "gilroy").click();
      await ready(page, "Gilroy");
      await page.keyboard.press("Escape");
      expect(await seen).toEqual(["pane ct-arrive", "pane ct-depart", "scrim ct-arrive", "scrim ct-depart"]);
      await expect(pane(page)).toHaveCount(0);
      await expect(scrim(page)).toHaveCount(0);
    });

    test("the row's name travels to the pane's title, and only one of them is ever to be read", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await open(page);
      const from = (await row(page, "gilroy").getByText("Gilroy", { exact: true }).boundingBox())!;
      await page.evaluate(() => {
        const w = window as unknown as { flight: { x: number; y: number }[] };
        w.flight = [];
        const look = () => {
          const el = document.querySelector("[data-carried]");
          if (el) { const r = el.getBoundingClientRect(); w.flight.push({ x: r.x, y: r.y }); }
          requestAnimationFrame(look);
        };
        look();
      });
      await row(page, "gilroy").click();
      await ready(page, "Gilroy");
      const title = pane(page).getByRole("heading", { level: 2, name: "Gilroy" });
      await expect(title).toHaveCount(1);
      await expect(page.locator("[data-carried]")).toHaveCount(0);
      await expect(title).toHaveCSS("opacity", "1");
      const to = (await title.boundingBox())!;
      const flight = await page.evaluate(() => (window as unknown as { flight: { x: number; y: number }[] }).flight);
      expect(flight.length).toBeGreaterThan(3);
      expect(Math.hypot(flight[0]!.x - from.x, flight[0]!.y - from.y), "it starts on the row").toBeLessThan(60);
      expect(Math.hypot(flight.at(-1)!.x - to.x, flight.at(-1)!.y - to.y), "it lands on the title").toBeLessThan(12);
    });
  });
});

test.describe("without script", () => {
  test.use({ javaScriptEnabled: false });
  test("a row is a link to the station", async ({ page }) => {
    await page.goto("/stations/");
    await row(page, "millbrae").click();
    await expect(page).toHaveURL(/\/stations\/millbrae\/$/);
  });
});
