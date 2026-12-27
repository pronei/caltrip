// A picked train becomes its kind (WP23, Task 12): one badge over the picked train, of any system, with its kind's
// glyph; it goes when the pick is closed or the train leaves the map. Build with PUBLIC_E2E=1
// PUBLIC_LIVE_URL=http://live.test (CI's e2e job). The network view is the fixture's, with the daytime recording's
// ferries (fixtures/marks.ts), at the fixture's own moment; a second view is pushed down the same stream.
import { expect, test, type Page } from "@playwright/test";
import type { NetworkView } from "@caltrip/data/live/browser";
import { LIVE, routeLive } from "./live";
import { AS_OF, withFerries } from "./fixtures/marks";
import ferries from "./fixtures/ferries.json" with { type: "json" };

// One train of each other system, from fixtures/network.json, and a boat from fixtures/ferries.json.
const VTA_ID = "vta:SC:4043092";
const MUNI_ID = "muni:SF:12132629";
const RAIL_ID = "rail:AM:545";
const FERRY_ID = ferries.vehicles[0].id;
/** Off at first: their cards' switches turn them on. */
const SWITCH: Record<string, string> = { ferry: "Ferries on the map", rail: "Regional rail on the map" };

type Drawn = { id: string; at: [number, number] };
type W = Window & {
  __caltripTrains(): Drawn[];
  __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement; jumpTo(o: object): void };
  __liveSend(topic: string, view: unknown): number;
};

/**
 * routeLive answers a stream with one snapshot and ends it; these tests push a second view down the same stream, so
 * the page's EventSource for the live service is one that reads /now/<topic> on opening and stays open, and
 * `__liveSend` sends a new snapshot to every open stream of a topic.
 */
async function holdStreams(page: Page) {
  await page.addInitScript((live) => {
    const Real = window.EventSource;
    const open = new Map<string, Held[]>();
    let id = 1;
    class Held extends EventTarget {
      readyState = 0;
      onopen: ((e: Event) => void) | null = null;
      onerror: ((e: Event) => void) | null = null;
      constructor(url: string) {
        super();
        const topic = decodeURIComponent(new URL(url).pathname.replace(/^\/sse\//, ""));
        open.set(topic, [...(open.get(topic) ?? []), this]);
        fetch(url.replace("/sse/", "/now/").replace(/\?.*$/, "")).then(async (res) => {
          if (this.readyState === 2) return;
          if (!res.ok) {
            this.readyState = 2;
            this.onerror?.(new Event("error"));
            return;
          }
          this.readyState = 1;
          this.onopen?.(new Event("open"));
          this.send(await res.text());
        });
      }
      send(data: string) {
        this.dispatchEvent(new MessageEvent("snapshot", { data, lastEventId: String(++id) }));
      }
      close() {
        this.readyState = 2;
      }
    }
    (window as unknown as { __liveSend(t: string, v: unknown): number }).__liveSend = (topic, view) => {
      const streams = (open.get(topic) ?? []).filter((s) => s.readyState === 1);
      for (const s of streams) s.send(JSON.stringify(view));
      return streams.length;
    };
    (window as unknown as { EventSource: unknown }).EventSource = function (url: string) {
      return url.startsWith(live) ? new Held(url) : new Real(url);
    };
  }, LIVE);
}

/** What the live service answers each page with: a pushed view replaces its topic's, so a stream that reopens gets it too. */
const served = new WeakMap<Page, Record<string, unknown>>();

async function open(page: Page, path: string, system?: string) {
  await page.clock.install({ time: AS_OF });
  await holdStreams(page);
  const views: Record<string, unknown> = { network: withFerries() };
  served.set(page, views);
  await routeLive(page, views);
  await page.goto(path);
  await page.waitForSelector('[class*="_shell_"][class*="_ready_"]', { timeout: 30_000 });
  if (system && SWITCH[system]) await page.getByRole("switch", { name: SWITCH[system] }).click();
}

/** Where the controller drew a train on its last frame (controller.vehiclePositions()), on the page; once it is drawn. */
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

/** The map centred on a train, wherever the Bay's framing left it. */
const centreOn = (page: Page, id: string) => page.evaluate((id) => {
  const w = window as unknown as W;
  w.__caltripMap.jumpTo({ center: w.__caltripTrains().find((t) => t.id === id)!.at });
}, id);

/** A second network view down the open stream (the first has arrived: its trains are drawn), and from now on. */
async function pushNetwork(page: Page, view: NetworkView) {
  served.get(page)!.network = view;
  expect(await page.evaluate((v) => (window as unknown as W).__liveSend("network", v), view)).toBeGreaterThan(0);
}
const withoutTrain = (id: string): NetworkView => {
  const v = withFerries();
  return { ...v, vehicles: v.vehicles.filter((t) => t.id !== id) };
};

test.describe("the picked train's badge", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const [id, kind, system] of [["614", "commuter-train", "caltrain"], ["bart:1973133", "metro-train", "bart"], [VTA_ID, "light-rail", "vta"], [MUNI_ID, "light-rail", "muni"], [FERRY_ID, "ferry", "ferry"], [RAIL_ID, "commuter-train", "rail"]]) {
    test(`picking ${id} turns its dot into the ${kind} badge, and closing turns it back`, { tag: system === "bart" ? "@core" : [] }, async ({ page }) => {
      await open(page, `/map/?train=${encodeURIComponent(id)}`, system);
      await drawn(page, id);
      await centreOn(page, id);
      const badge = page.locator("[data-badge]");
      await expect(badge).toBeVisible();
      await expect(badge).toHaveAttribute("data-kind", kind);
      await expect(badge).toHaveCount(1);
      // The controller places it on the frame after the map moved.
      await expect.poll(async () => {
        const at = await drawn(page, id);
        const box = (await badge.boundingBox())!;
        return Math.max(Math.abs(box.x + box.width / 2 - at.x), Math.abs(box.y + box.height / 2 - at.y));
      }).toBeLessThanOrEqual(2);
      if (system === "caltrain") {
        // Its chip stays beside it, without the Signal ring; its dot says what it knows, not "picked".
        const mark = page.locator(`button[data-train="${id}"]`);
        await expect(mark).toHaveAttribute("data-picked", "");
        await expect(mark).not.toHaveAttribute("data-state", "picked");
        await expect(mark.locator(".ct-signal")).toHaveCount(0);
        // 7px off the disc, on whichever side of it keeps clear of the station names (#187).
        const chip = (await mark.locator('[class*="_trainLabel_"]').boundingBox())!, disc = (await badge.boundingBox())!;
        const cx = disc.x + disc.width / 2, cy = disc.y + disc.height / 2;
        const dx = Math.max(chip.x - cx, 0, cx - (chip.x + chip.width)), dy = Math.max(chip.y - cy, 0, cy - (chip.y + chip.height));
        expect(Math.hypot(dx, dy) - disc.width / 2).toBeCloseTo(7, 0);
      }
      await page.getByRole("button", { name: /Stop following/ }).click();
      await expect(badge).toBeHidden();
    });
  }

  test("with reduced motion nothing animates", async ({ page }) => {
    await open(page, "/map/?train=614");
    await expect(page.locator("[data-badge]")).toBeVisible();
    await expect(page.locator("[data-badge]")).toHaveAttribute("data-still", "");
    expect(await page.locator("[data-badge]").evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  });

  test("a picked train that leaves the map takes its badge with it", async ({ page }) => {
    await open(page, "/map/?train=614");
    await drawn(page, "614");
    await expect(page.locator("[data-badge]")).toBeVisible();
    await pushNetwork(page, withoutTrain("614"));
    // Out of 511's view, the timetable still places it (honestly, as from the timetable) until its run ends: an hour
    // on, it has reached San Jose and is on neither.
    await page.clock.fastForward("01:00:00");
    await expect(page.locator("[data-badge]")).toBeHidden();
    await expect(page.getByText("Train 614 isn’t on the line right now").filter({ visible: true })).toBeVisible();
  });

  test("another system's picked train that leaves the map takes its badge with it", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133");
    await drawn(page, "bart:1973133");
    await expect(page.locator("[data-badge]")).toBeVisible();
    await pushNetwork(page, withoutTrain("bart:1973133"));
    await expect(page.locator("[data-badge]")).toBeHidden();
    await expect(page.getByText("That train isn’t on the map right now").filter({ visible: true })).toBeVisible();
  });

  test("a picked train whose system is switched off lets its badge go, and switching back on doesn't bring it back", { tag: "@core" }, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, "/map/?train=bart%3A1973133");
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    await page.getByRole("switch", { name: "BART on the map" }).click();
    await expect(badge).toBeHidden();
    await page.getByRole("switch", { name: "BART on the map" }).click();
    // Its train is drawn again: the moment a badge would come back, if it were going to.
    await drawn(page, "bart:1973133");
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(badge).toBeHidden();
    expect(errors).toEqual([]);
  });

  // A host left where its train was is what the badge would Arrive at when the train comes back (controller.ts ›
  // placeBadge: a host whose train stays undrawn past a Depart is hidden). The train is picked again after its system
  // is switched off and on, with the map moved meanwhile so the old place is nowhere near the new one: the first frame
  // the badge is painted in has it on its train, in both axes, never at the place it left.
  test("a train let go with its system and picked again when it comes back first appears on its train, not where it was", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, "/map/?train=614");
    const host = page.locator('[class*="_badgeHost_"]');
    const before = await drawn(page, "614");
    await expect(page.locator("[data-badge]")).toBeVisible();
    await page.getByRole("switch", { name: "Caltrain on the map" }).click();
    await expect(page.locator("[data-badge]")).toBeHidden();
    // Once it has had time to Depart the host is hidden, not left where the train was.
    await expect(host).toHaveCSS("visibility", "hidden");
    // The rider moves the map (a drag, which the Bay's framing no longer follows), so the switch leaves it where it is.
    await page.mouse.move(500, 450);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(500 - 25 * i, 450 - 10 * i);
    await page.mouse.up();
    await page.getByRole("switch", { name: "Caltrain on the map" }).click();
    const after = await drawn(page, "614");
    expect(Math.hypot(after.x - before.x, after.y - before.y), "the old place is well away from the train now").toBeGreaterThan(40);
    // From here, every painted frame with the badge in a shown host is recorded; the first is the one that counts.
    await page.evaluate(() => {
      const w = window as unknown as { __caltripTrains(): { id: string; at: [number, number] }[]; __caltripMap: { project(p: [number, number]): { x: number; y: number }; getContainer(): HTMLElement }; __first?: { dx: number; dy: number } };
      const tick = () => {
        const h = document.querySelector('[class*="_badgeHost_"]') as HTMLElement;
        const d = w.__caltripTrains().find((t) => t.id === "614");
        if (!w.__first && d && h.style.visibility !== "hidden" && h.querySelector("[data-badge]")) {
          const box = w.__caltripMap.getContainer().getBoundingClientRect(), p = w.__caltripMap.project(d.at), at = h.getBoundingClientRect();
          w.__first = { dx: at.left - (box.left + p.x), dy: at.top - (box.top + p.y) };
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.locator("[data-trains] button[data-train-row='614']").click();
    await expect(page.locator("[data-badge]")).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __first?: unknown }).__first !== undefined)).toBe(true);
    const first = await page.evaluate(() => (window as unknown as { __first: { dx: number; dy: number } }).__first);
    expect(Math.abs(first.dx), JSON.stringify(first)).toBeLessThanOrEqual(2);
    expect(Math.abs(first.dy), JSON.stringify(first)).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test("while its system is the only one on, the badge's ring is its line's colour; with another on, it is the surface again", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("caltrip.mapSystems", JSON.stringify({ caltrain: false, bart: true, vta: false, muni: false, ferry: false, rail: false })));
    await open(page, "/map/?train=bart%3A1973133");
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    // bart:1973133 runs on the Yellow line: #ffff33 in the network file.
    const ring = () => badge.evaluate((el) => getComputedStyle(el.querySelector("[data-disc]")!).boxShadow);
    await expect.poll(ring).toContain("rgb(255, 255, 51)");
    await page.getByRole("switch", { name: "VTA light rail on the map" }).click();
    await expect.poll(ring).not.toContain("rgb(255, 255, 51)");
    await expect(badge).not.toHaveAttribute("style", /--badge-ring/);
  });

  test("a train picked while its system is off gets its badge when the system comes on, on its train", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem("caltrip.mapSystems", JSON.stringify({ bart: false })));
    await open(page, "/map/?train=bart%3A1973133");
    const badge = page.locator("[data-badge]");
    await expect(badge).toHaveCount(0);
    // Meanwhile the map moves on.
    await page.evaluate(() => {
      const m = (window as unknown as { __caltripMap: { getCenter(): { lng: number; lat: number }; jumpTo(o: object): void } }).__caltripMap;
      const c = m.getCenter();
      m.jumpTo({ center: [c.lng + 0.05, c.lat] });
    });
    await page.waitForTimeout(500);
    await page.getByRole("switch", { name: "BART on the map" }).click();
    await expect(badge).toBeVisible();
    // Measured once, not polled: it shows on its train from its first frame.
    const at = await drawn(page, "bart:1973133");
    const box = (await badge.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test("to the Station view and back, the badge is on its train again at once", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133");
    await drawn(page, "bart:1973133");
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    const views = page.getByRole("navigation", { name: "Map views" });
    await views.getByRole("link", { name: "Station", exact: true }).click();
    await expect(page.locator('[class*="_shell_"]')).toHaveAttribute("data-shortcut", "station");
    await expect(badge).toHaveCount(0);
    await views.getByRole("link", { name: "Bay", exact: true }).click();
    await expect(badge).toBeVisible();
    // Measured once, not polled: the host is placed before the badge paints, not on a later frame.
    const at = await drawn(page, "bart:1973133");
    const box = (await badge.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThanOrEqual(2);
  });

  test("put away and back, the pane's Glide carries the badge with its train", async ({ page }) => {
    await open(page, "/map/?train=bart%3A1973133");
    const badge = page.locator("[data-badge]");
    await expect(badge).toBeVisible();
    for (const name of ["Hide panel", "Show panel"]) {
      await page.getByRole("button", { name }).click();
      await expect.poll(async () => {
        const at = await drawn(page, "bart:1973133");
        const box = (await badge.boundingBox())!;
        return Math.abs(box.x + box.width / 2 - at.x) + Math.abs(box.y + box.height / 2 - at.y);
      }).toBeLessThanOrEqual(2);
    }
  });
});

type Frame = { t: number; d: number; glyph: string; glyphBox: number; opacity: string; fill: string; pulse: boolean };
type Held = Window & { __held: Animation[]; __animate?: Element["animate"]; __measure(at: number[]): Frame[] | null; __frames?: Frame[] | null };
/**
 * Every Web Animation started from now on, held paused at its start, so a test can step through it frame by frame.
 * With `at`, the badge is measured at those moments as soon as the code that started its first held animation has run
 * (in a microtask), into `__frames`: a leaving badge can't wait for another round trip, as usePresence takes it away
 * DUR.stop (320 ms) after it starts leaving whatever its animation is doing.
 */
const holdAnimations = (page: Page, at?: number[]) => page.evaluate((at) => {
  const w = window as unknown as Held;
  w.__held = [];
  w.__frames = undefined;
  // The badge at each moment of the held animations: the disc's size, the glyph's visibility, size and opacity, the disc's
  // colour, and whether its pulse is drawn.
  w.__measure = (at) => {
    const el = document.querySelector("[data-badge]");
    if (!el) return null;
    const disc = el.querySelector("[data-disc]")!, glyph = el.querySelector("[data-glyph] svg")!, fill = el.querySelector("[data-fill]")!;
    return at.map((t) => {
      for (const a of w.__held) a.currentTime = t;
      return { t, d: disc.getBoundingClientRect().width, glyph: getComputedStyle(glyph).visibility, glyphBox: glyph.getBoundingClientRect().width, opacity: getComputedStyle(glyph).opacity, fill: getComputedStyle(fill).backgroundColor, pulse: el.querySelector("[data-pulse]") !== null };
    });
  };
  const animate = (w.__animate ??= Element.prototype.animate);
  let measuring = false;
  Element.prototype.animate = function (...args: Parameters<Element["animate"]>) {
    const a = animate.apply(this, args);
    a.pause();
    // Measured once, after the code that started the badge's first held animation (and its others with it) has run.
    if (at && !measuring && this.closest("[data-badge]")) {
      measuring = true;
      queueMicrotask(() => (w.__frames = w.__measure(at)));
    }
    w.__held.push(a);
    return a;
  };
}, at);
/** The badge at each moment of the held animations, measured now. */
const frames = async (page: Page, at: number[]) => {
  await expect(page.locator("[data-badge]")).toHaveCount(1);
  return (await page.evaluate((at) => (window as unknown as Held).__measure(at), at))!;
};
/** The frames holdAnimations measured as the held animations started. */
const framesHeld = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => (window as unknown as Held).__frames !== undefined)).toBe(true);
  const f = await page.evaluate(() => (window as unknown as Held).__frames);
  expect(f, "the badge was there when its animations started").not.toBeNull();
  return f!;
};
/** The held animations run to their end, and new ones run freely again. */
const release = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __held: Animation[]; __animate: Element["animate"] };
  for (const a of w.__held) a.finish();
  Element.prototype.animate = w.__animate;
});

test.describe("the badge with motion", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });

  test("it grows from the dot (Arrive, 180 ms), its glyph whole from 22px, Rolls to ink, pulses at rest, and Departs back to the dot", async ({ page }) => {
    await open(page, "/map/");
    await drawn(page, "614");
    await holdAnimations(page);
    await page.locator("[data-trains] button").filter({ hasText: /\b614\b/ }).first().click();
    await expect(page.locator("[data-badge]")).toHaveCount(1);
    const pick = await frames(page, [0, 30, 50, 60, 120, 180]);
    expect(pick[0].d).toBe(12);
    expect(pick.at(-1)!.d).toBe(28);
    for (let i = 1; i < pick.length; i++) expect(pick[i].d).toBeGreaterThanOrEqual(pick[i - 1].d);
    for (const f of pick) {
      // Under 22px no glyph; from 22px the glyph whole: never scaled, never faded.
      expect(f.glyph, `${f.t} ms, ${f.d}px`).toBe(f.d < 22 ? "hidden" : "visible");
      expect(f.glyphBox).toBe(19);
      expect(f.opacity).toBe("1");
    }
    // A Caltrain badge starts in its service colour and Rolls to ink.
    expect(pick[0].fill).not.toBe(pick.at(-1)!.fill);
    await release(page);
    await expect.poll(() => page.locator("[data-badge] [data-pulse]").evaluate((el) => el.getAnimations().some((a) => a.effect?.getTiming().iterations === Infinity))).toBe(true);
    // Closing: the pulse stops at once; Depart, 135 ms, and under 22px the glyph goes.
    await holdAnimations(page, [0, 45, 90, 135]);
    await page.getByRole("button", { name: /Stop following/ }).click();
    const close = await framesHeld(page);
    for (const f of close) expect(f.pulse, `${f.t} ms`).toBe(false);
    expect(close[0].d).toBe(28);
    expect(close.at(-1)!.d).toBe(12);
    for (const f of close) expect(f.glyph, `${f.t} ms, ${f.d}px`).toBe(f.d < 22 ? "hidden" : "visible");
    expect(close.at(-1)!.fill).toBe(pick[0].fill);
    await release(page);
    await expect(page.locator("[data-badge]")).toHaveCount(0);
  });
});
