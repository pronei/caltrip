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

  test("a double click opens it and leaves it open", async ({ page }) => {
    await open(page);
    const box = (await row(page, "millbrae").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await expect(scrim(page)).toBeVisible();
    await page.mouse.down({ clickCount: 2 }); // the second click of the two, now over the scrim
    await page.mouse.up({ clickCount: 2 });
    await ready(page, "Millbrae");
    await page.waitForTimeout(300);
    await expect(pane(page, "Millbrae")).toBeVisible();
    await page.mouse.click(x, y);
    await expect(pane(page)).toHaveCount(0);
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

  test("its file never comes: after a while it says so too, and shows it if it comes after all", async ({ page }) => {
    await open(page);
    let answer = () => {};
    await page.route("**/stations/pane/**", async (r) => { await new Promise<void>((done) => { answer = done; }); await r.continue(); });
    await row(page, "millbrae").click();
    await expect(pane(page, "Millbrae")).toBeVisible();
    await expect(pane(page)).not.toContainText(OFFLINE);
    await expect(pane(page).locator('a[href="/stations/millbrae/"]')).toBeVisible({ timeout: 9000 });
    await expect(pane(page)).toContainText(OFFLINE);
    answer();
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

const at = (clock: string) => `2026-12-01T${clock}:00-08:00`;
const elevator = { id: "elev", severity: "minor", title: "Elevator out of service at Millbrae, northbound", body: "Use the ramp.", affects: { stationIds: ["millbrae"], trainNumbers: [], routeIds: [] }, startsAt: at("08:00"), endsAt: "2027-01-04T20:00:00-08:00", provenance: "live" };
const live = (station: string, extra: Record<string, unknown>) => ({ [`station/${station}`]: { source: "511", stale: false, asOf: new Date(EVENING.getTime() - 20_000).toISOString(), station, departures: [], alerts: [], ...extra } });
const departure = (train: number, departs: string, extra: Record<string, unknown> = {}) => ({ train, service: "local", direction: "nb", departs, scheduledAt: at(departs), status: "scheduled", provenance: "live", ...extra });
const way = (page: Page, name: string) => pane(page).getByRole("list", { name, exact: true });
/** Each row's train and its time in the timetable: ["523", "6:04"]. */
const trains = (page: Page, name: string) => way(page, name).getByRole("listitem").evaluateAll((lis) => lis.map((li) => {
  const n = li.querySelector("a")!.getAttribute("href")!.split("/")[2]!;
  return [n, /\d{1,2}:\d\d/.exec(li.textContent!.replace(n, " "))![0]];
}));

test.describe("a Caltrain station", () => {
  test("Millbrae shows the next three each way, from the timetable, and its board's link", { tag: "@core" }, async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    await expect(pane(page).getByRole("heading", { level: 4, name: "Northbound" })).toBeVisible();
    await expect(pane(page).getByRole("heading", { level: 4, name: "Southbound" })).toBeVisible();
    for (const name of ["Northbound", "Southbound"]) {
      await expect(way(page, name).getByRole("listitem")).toHaveCount(3);
      const minutes = (await trains(page, name)).map(([, t]) => { const [h, m] = t!.split(":").map(Number); return h! * 60 + m!; });
      expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
      expect(minutes[0]).toBeGreaterThanOrEqual(5 * 60 + 57);
    }
    await expect(way(page, "Northbound").getByRole("listitem").first()).toContainText("San Francisco");
    await expect(pane(page)).toContainText("From the published timetable.");
    await expect(pane(page).getByRole("link", { name: "Full board" })).toHaveAttribute("href", "/stations/millbrae/");
  });

  test("the rows are the station board's own", async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    await expect(way(page, "Northbound").getByRole("listitem")).toHaveCount(3);
    const mine = await trains(page, "Northbound");
    await page.goto("/stations/millbrae/");
    const board = page.getByRole("tabpanel", { name: "Northbound" }).getByRole("listitem");
    await expect(board.first()).toBeVisible();
    const words = await board.allTextContents();
    for (const [train, time] of mine) expect(words.some((w) => w.includes(train!) && w.includes(time!)), train).toBe(true);
  });

  test("511's changes show on the rows, and an alert naming the station shows above them", async ({ page }) => {
    await open(page, "/stations/?station=millbrae", DESK, live("millbrae", { departures: [departure(151, "18:24", { delayMinutes: 6, expectedAt: at("18:30") })], alerts: [elevator, { ...elevator, id: "else", title: "Another station's", affects: { ...elevator.affects, stationIds: ["palo-alto"] } }] }));
    await expect(way(page, "Northbound").getByRole("listitem").filter({ hasText: "151" })).toContainText(/6 min/);
    await expect(pane(page)).toContainText("Times are the published timetable; delays and boarding are from 511.");
    const alerts = pane(page).getByRole("list", { name: "Alerts" }).getByRole("listitem");
    await expect(alerts).toHaveCount(1);
    await expect(alerts).toContainText(elevator.title);
    await expect(alerts).toContainText("Through Jan 4, 2027");
    await expect(alerts).toContainText("From 511");
    expect((await alerts.boundingBox())!.y).toBeLessThan((await pane(page).getByRole("heading", { name: "Departures" }).boundingBox())!.y);
  });

  test("a train 511 still expects stays, though its time has passed; one that has left or is cancelled doesn't", async ({ page }) => {
    await open(page, "/stations/?station=millbrae", DESK, live("millbrae", { departures: [
      departure(149, "17:54", { delayMinutes: 9, expectedAt: at("18:03") }), departure(523, "18:04", { status: "departed", expectedAt: at("17:57") }), departure(151, "18:24", { status: "cancelled" }),
    ] }));
    await expect(way(page, "Northbound").getByRole("listitem")).toHaveCount(3);
    const numbers = (await trains(page, "Northbound")).map(([n]) => n);
    expect(numbers[0]).toBe("149");
    expect(numbers).not.toContain("523");
    expect(numbers).not.toContain("151");
    await expect(pane(page), "left out, and said so").toContainText("Cancelled: train 151 at 6:24 PM.");
  });

  test("a train that is boarding stays when its minute has passed", async ({ page }) => {
    await open(page, "/stations/?station=millbrae", DESK, live("millbrae", { departures: [departure(149, "17:54", { status: "boarding", expectedAt: "2026-12-01T17:56:40-08:00" })] }));
    await expect(way(page, "Northbound").getByRole("listitem").first()).toContainText(/149.*Boarding/);
  });

  test("every train one way cancelled: it says that, and that 511 says so", async ({ page }) => {
    await page.goto("/stations/");
    const src = await page.evaluate(() => fetch("/schedule/millbrae.json").then((r) => r.json())) as { services: Record<string, { trains: { number: number; direction: string; stops: { departs: string }[] }[] }> };
    const gone = new Map(Object.values(src.services).flatMap((x) => x.trains).filter((x) => x.direction === "nb" && x.stops[0]!.departs >= "17:00" && x.stops[0]!.departs < "20:00").map((x) => [`${x.number}-${x.stops[0]!.departs}`, departure(x.number, x.stops[0]!.departs, { status: "cancelled" })]));
    await open(page, "/stations/?station=millbrae", DESK, live("millbrae", { departures: [...gone.values()] }));
    await expect(pane(page)).toContainText("No northbound trains are running in the next 90 minutes");
    await expect(pane(page)).toContainText(/Cancelled: train 523 at 6:04 PM, train 151 at 6:24 PM, /);
    await expect(pane(page)).not.toContainText("No northbound trains in the next 90 minutes");
    await expect(pane(page)).toContainText("delays and boarding are from 511");
    await expect(pane(page)).not.toContainText("No live data");
    await expect(way(page, "Southbound").getByRole("listitem")).toHaveCount(3);
  });

  test("with no live service the timetable rows are there within two seconds", async ({ page }) => {
    await page.clock.setFixedTime(EVENING);
    await page.route("http://live.test/**", () => {}); // never answers
    await page.goto("/stations/?station=millbrae");
    await expect(pane(page, "Millbrae")).toBeVisible();
    await expect(way(page, "Northbound").getByRole("listitem")).toHaveCount(3, { timeout: 2000 });
  });

  test("Stanford has no departures and says why", async ({ page }) => {
    await open(page, "/stations/?station=stanford");
    await ready(page, "Stanford");
    await expect(pane(page)).toContainText("No trains stop at Stanford in the published timetable.");
    await expect(pane(page).getByRole("heading", { level: 4 })).toHaveCount(0);
    await expect(pane(page).getByRole("link", { name: /^Plan/ })).toHaveCount(0);
  });

  test("San Francisco, the end of the line, shows one direction and says so for the other", async ({ page }) => {
    await open(page, "/stations/?station=san-francisco");
    await expect(way(page, "Southbound").getByRole("listitem")).toHaveCount(3);
    await expect(pane(page)).toContainText("San Francisco is the end of the line northbound");
    await expect(way(page, "Northbound")).toHaveCount(0);
  });

  test("Plan from here and Plan to here carry the station", async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    await ready(page, "Millbrae");
    await expect(pane(page).getByRole("link", { name: "Plan from here" })).toHaveAttribute("href", "/plan?from=millbrae");
    await expect(pane(page).getByRole("link", { name: "Plan to here" })).toHaveAttribute("href", "/plan?to=millbrae");
  });

  test("its buses and shuttles, as its page names them", async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    await ready(page, "Millbrae");
    const routes = pane(page).getByRole("list", { name: "Buses and shuttles" });
    await expect(routes).toContainText("SamTrans buses");
    await expect(routes).not.toContainText("BART");
    await expect(pane(page)).toContainText("Routes that stop within 350 m of the station");
  });

  test("Escape closes the live label's card first, then the pane", async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    const label = pane(page).getByRole("button", { name: /Timetable/ });
    await label.click();
    await expect(label).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(label).toHaveAttribute("aria-expanded", "false");
    await expect(pane(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pane(page)).toHaveCount(0);
  });

  test("its stream is open only while the pane is", async ({ page }) => {
    await open(page);
    const opened: string[] = [], ended: string[] = [];
    const ours = (url: string) => url.startsWith("http://live.test/sse/station/");
    page.on("request", (r) => { if (ours(r.url())) opened.push(r.url()); });
    page.on("requestfailed", (r) => { if (ours(r.url())) ended.push(r.url()); });
    await page.route("http://live.test/sse/**", () => {}); // held open, as a stream is
    await page.waitForTimeout(300);
    expect(opened).toEqual([]);
    await row(page, "millbrae").click();
    await expect.poll(() => opened.length).toBe(1);
    expect(ended).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(pane(page)).toHaveCount(0);
    await expect.poll(() => ended.length, "the stream is let go").toBe(1);
    expect(opened.length).toBe(1);
  });
});

test.describe("every other system's station", () => {
  const near = (page: Page, name: RegExp) => pane(page).getByRole("button", { name });

  test("a BART station lists its lines and says what Caltrip lacks", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await row(page, "bart:embarcadero-bart").click();
    await ready(page, "Embarcadero");
    await expect(pane(page).getByRole("heading", { name: "Lines here" })).toBeVisible();
    const lines = pane(page).getByRole("list", { name: "BART lines here" }).getByRole("listitem");
    expect(await lines.count()).toBeGreaterThan(2);
    await expect(lines.filter({ hasText: "Red" })).toContainText(/ to /);
    await expect(pane(page)).toContainText("Caltrip has no departure times for BART yet.");
    await expect(pane(page)).not.toContainText(/\blive\b/i);
    expect(await pane(page).innerText()).not.toMatch(/\d{1,2}:\d\d|\bin \d+ min/);
    await expect(pane(page).getByRole("link", { name: /^Plan/ })).toHaveCount(0);
  });

  test("Connections opens the other system's station in the same pane", async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await near(page, /^BART · Millbrae\s*,\s*Change here: Red, Yellow$/).click();
    await expect.poll(() => station(page)).toBe("bart:millbrae-bart");
    expect(page.url(), "an id is readable in the address").toContain("?station=bart:millbrae-bart");
    await expect(pane(page)).toHaveCount(1);
    await expect(pane(page).getByRole("heading", { name: "Lines here" })).toBeVisible();
    await expect(pane(page)).toBeFocused();
    await expect(near(page, /^Caltrain · Millbrae/)).toBeVisible();
  });

  test("Back after that closes the pane in one press", async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await near(page, /^BART · Millbrae/).click();
    await expect.poll(() => station(page)).toBe("bart:millbrae-bart");
    await page.goBack();
    await expect(pane(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/stations/");
    await expect(row(page, "millbrae")).toBeFocused();
  });

  test("the pane starts at the top of the next station", async ({ page }) => {
    await open(page, "/stations/", { width: 390, height: 500 });
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await near(page, /^BART · Millbrae/).click();
    await expect(pane(page).getByRole("heading", { name: "Lines here" })).toBeVisible();
    await expect(pane(page).getByRole("heading", { level: 2 })).toBeInViewport();
  });

  test("a ferry terminal and a regional rail station each open", async ({ page }) => {
    await open(page);
    for (const [system, said] of [["ferry", "ferries"], ["rail", "regional rail"], ["muni", "Muni Metro"], ["vta", "VTA light rail"]]) {
      await page.locator(`[data-row^="${system}:"] a`).first().click();
      await expect(pane(page)).toContainText(`Caltrip has no departure times for ${said} yet.`);
      expect(await pane(page).getByRole("list", { name: /lines here$/ }).getByRole("listitem").count()).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(pane(page)).toHaveCount(0);
    }
  });

  test("a stop on no line's list opens too, and says why", async ({ page }) => {
    await open(page);
    await page.locator('[data-row^="loose|"] a').first().click();
    await expect(pane(page)).toContainText("this one is served only on the way back, or by some trips");
    await expect(pane(page).getByRole("link", { name: "On the Lines map" })).toHaveCount(0);
    await expect(pane(page)).not.toContainText("0 lines");
  });
});

test.describe("find it", () => {
  test("two map links, the coordinates and Caltrip's own map", async ({ page }) => {
    await open(page, "/stations/?station=millbrae");
    await ready(page, "Millbrae");
    const link = (name: string) => pane(page).getByRole("link", { name, exact: true });
    await expect(link("Open in Google Maps")).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=37\.59\d{3},-122\.38\d{3}$/);
    await expect(link("Apple Maps")).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\/\?ll=37\.59\d{3},-122\.38\d{3}&q=Millbrae$/);
    await expect(pane(page)).toContainText(/Latitude and longitude: 37\.\d{4}, -122\.\d{4}/);
    await expect(link("Millbrae platforms on the live map")).toHaveAttribute("href", "/map/millbrae/platforms");
    await pane(page).getByRole("button", { name: /^BART · Millbrae/ }).click();
    await expect(link("On the Lines map")).toHaveAttribute("href", "/map/lines/?stop=bart:millbrae-bart");
  });

  test("opening a pane asks no other site for anything", async ({ page }) => {
    await open(page);
    const hosts = new Set<string>();
    page.on("request", (r) => hosts.add(new URL(r.url()).host));
    for (const id of ["millbrae", "bart:embarcadero-bart"]) {
      await row(page, id).click();
      await expect(pane(page).getByRole("heading", { name: "Find it" })).toBeVisible();
      await page.waitForTimeout(500);
      await page.keyboard.press("Escape");
      await expect(pane(page)).toHaveCount(0);
    }
    expect([...hosts].sort()).toEqual([new URL(page.url()).host, "live.test"].sort());
  });
});

test.describe("its timetable can't be had", () => {
  test.use({ serviceWorkers: "block" });
  test("Departures says so; the rest of the pane is there", async ({ page }) => {
    await open(page);
    await page.route("**/schedule/millbrae.json", (r) => r.abort());
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await expect(pane(page)).toContainText(OFFLINE);
    await expect(pane(page).getByRole("link", { name: "Full board" })).toBeVisible();
    await page.unroute("**/schedule/millbrae.json");
    await page.keyboard.press("Escape");
    await row(page, "millbrae").click();
    await expect(way(page, "Northbound").getByRole("listitem")).toHaveCount(3);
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

test.describe("the photo", () => {
  const photo = (page: Page) => pane(page).locator("figure");

  test("Millbrae's pane leads with its photo and its credit", { tag: "@core" }, async ({ page }) => {
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    const img = photo(page).getByRole("img", { name: /^A red and white electric train at Millbrae/ });
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute("width", "960");
    await expect(img).toHaveAttribute("height", "540");
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(960);
    await expect(img).toHaveCSS("opacity", "1");
    const box = (await img.boundingBox())!, name = (await pane(page).getByRole("heading", { level: 2 }).boundingBox())!;
    expect([box.x, box.width], "edge to edge").toEqual([960, 480]);
    expect(box.height).toBeCloseTo(270, 0);
    expect(name.y, "the name is under it").toBeGreaterThan(box.y + box.height);
    const credit = photo(page).locator("figcaption");
    await expect(credit).toHaveText("Photo: 4300streetcar · CC BY 4.0, 2026 · Wikimedia Commons · cropped");
    await expect(credit.getByRole("link", { name: "4300streetcar" })).toHaveAttribute("href", /^https:\/\/commons\.wikimedia\.org\/wiki\/File:Caltrain_train_137/);
    await expect(credit.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0");
  });

  test("the longest credit stays inside its picture on a phone", async ({ page }) => {
    await open(page, "/stations/?station=california-avenue", { width: 320, height: 640 });
    await ready(page, "California Avenue");
    const box = (await photo(page).getByRole("img").boundingBox())!, credit = (await photo(page).locator("figcaption").boundingBox())!;
    expect(credit.x).toBeGreaterThanOrEqual(box.x);
    expect(credit.x + credit.width).toBeLessThanOrEqual(box.x + box.width);
    expect(credit.y + credit.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
    expect(credit.height, "most of the picture shows").toBeLessThan(box.height / 3);
  });

  test("a station without a photo has no photo block", async ({ page }) => {
    await open(page, "/stations/?station=bart:millbrae-bart");
    await ready(page, "Millbrae");
    await expect(pane(page).getByRole("img")).toHaveCount(0);
    await expect(photo(page)).toHaveCount(0);
  });

  test("a photo that can't be fetched leaves no broken image", async ({ page }) => {
    await page.route("**/stations/photos/**", (r) => r.abort());
    await open(page);
    await row(page, "millbrae").click();
    await ready(page, "Millbrae");
    await expect(photo(page)).toHaveCount(0);
    await expect(pane(page).getByRole("heading", { level: 2, name: "Millbrae" })).toBeVisible();
    // The next station's is its own: one that failed doesn't take the others with it.
    await page.unroute("**/stations/photos/**");
    await page.keyboard.press("Escape");
    await row(page, "gilroy").click();
    await ready(page, "Gilroy");
    await expect(photo(page).getByRole("img")).toBeVisible();
  });
});
