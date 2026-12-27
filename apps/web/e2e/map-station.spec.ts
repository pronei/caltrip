// The Station view's passing states (WP19): a train is drawn only while 511's times say it is arriving, at the
// platform or departing, each with a banner, on the page's clock; with no live data there is none. The station view
// here is test data built for the test (`source: "511"`, never served anywhere): one southbound train arriving 20 s
// after EVENING and leaving 50 s after that. Build with PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test (CI's e2e job).
// SHOTS=<dir> keeps a screenshot of each state at each size and theme.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const PATH = "/map/palo-alto/platforms/";
const T0 = EVENING.getTime();
const ARRIVES = T0 + 20_000;
const LEAVES = ARRIVES + 50_000;
const iso = (ms: number) => new Date(ms).toISOString();
const VIEW = {
  source: "511", stale: false, asOf: iso(T0 - 20_000), station: "palo-alto", alerts: [],
  departures: [{
    train: "522", service: "express", direction: "sb", destination: "san-jose-diridon", departs: "17:57",
    scheduledAt: iso(T0), expectedAt: iso(ARRIVES), arrivesAt: iso(ARRIVES), leavesAt: iso(LEAVES), delayMinutes: 0, status: "scheduled", provenance: "live",
  }, {
    // The next northbound train, from the timetable only: an outline, never a train.
    train: "425", service: "limited", direction: "nb", destination: "san-francisco", departs: "18:10",
    scheduledAt: iso(T0 + 13 * 60_000), status: "scheduled", provenance: "schedule",
  }],
};
/** When to look, from EVENING, and what the page should say then. */
const STATES = [
  { at: 0, kind: "arriving", banner: "Now arriving · Express 522 · southbound platform" },
  { at: 25_000, kind: "at-platform", banner: "At the platform · Express 522 · boards now, leaves 5:58 PM" },
  { at: 75_000, kind: "departing", banner: "Now departing · Express 522 · next stop" },
] as const;

const banner = (page: Page) => page.getByRole("status").filter({ has: page.locator("[data-dot]") });
const train = (page: Page) => page.locator('[data-train="522"]');

/**
 * routeLive answers /sse/<topic> with one snapshot and ends the response, which a browser takes as a dropped stream
 * (the client then rightly marks the view stale). These tests need a stream that stays open, so the page's
 * EventSource for live.test reads the topic's snapshot from /now/<topic> and then sends a heartbeat every 10 s.
 */
async function holdStreamsOpen(page: Page) {
  await page.addInitScript((live) => {
    const Real = window.EventSource;
    class Held extends EventTarget {
      readyState = 0;
      onopen: ((e: Event) => void) | null = null;
      onerror: ((e: Event) => void) | null = null;
      private timer?: ReturnType<typeof setInterval>;
      constructor(url: string) {
        super();
        const now = url.replace("/sse/", "/now/").replace(/\?.*$/, "");
        fetch(now).then(async (res) => {
          if (this.readyState === 2) return;
          if (!res.ok) { this.readyState = 2; this.onerror?.(new Event("error")); return; }
          this.readyState = 1;
          this.onopen?.(new Event("open"));
          this.dispatchEvent(new MessageEvent("snapshot", { data: await res.text(), lastEventId: "1" }));
          this.timer = setInterval(() => this.dispatchEvent(new MessageEvent("heartbeat", { data: "{}" })), 10_000);
        });
      }
      close() { this.readyState = 2; clearInterval(this.timer); }
    }
    (window as unknown as { EventSource: unknown }).EventSource = function (url: string) {
      return url.startsWith(live) ? new Held(url) : new Real(url);
    };
  }, "http://live.test");
}

async function open(page: Page, views: Record<string, unknown> = { "station/palo-alto": VIEW }) {
  // A fixed clock: the page's one-second tick reads it, and the stream's own timers run in real time.
  await page.clock.setFixedTime(EVENING);
  await holdStreamsOpen(page);
  await routeLive(page, views);
  await page.goto(PATH);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
}
async function at(page: Page, ms: number) {
  await page.clock.setFixedTime(new Date(T0 + ms));
  await page.waitForTimeout(1_200);
}

test.describe("Station view states", () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });

  test("arriving, then at the platform, then departing, then gone", { tag: "@core" }, async ({ page }) => {
    await open(page);
    for (const s of STATES) {
      await at(page, s.at);
      await expect(train(page)).toHaveAttribute("data-status", s.kind);
      await expect(banner(page)).toContainText(s.banner);
      await expect(page.locator('[data-train="425"]')).toHaveAttribute("data-status", "next");
      await expect(page.locator('[data-train="425"]')).toContainText(/in 1[23] min, scheduled/);
      await expect(page.locator('[data-row="522"]')).toContainText(s.kind === "arriving" ? "Now arriving" : s.kind === "at-platform" ? "At the platform" : "Now departing");
    }
    await at(page, 110_000);
    await expect(train(page)).toHaveCount(0);
    await expect(page.locator("[data-dot]")).toHaveCount(0);
  });

  test("the banner's words never blink; its dot pulses", async ({ page }) => {
    await open(page);
    await at(page, 0);
    await expect(banner(page)).toBeVisible();
    const anim = await page.locator("[data-dot]").first().evaluate((dot) => {
      const words = dot.nextElementSibling!;
      const names = (el: Element) => [el, ...el.querySelectorAll("*")].map((e) => getComputedStyle(e).animationName);
      return { words: names(words), dot: names(dot) };
    });
    expect(anim.words.every((n) => n === "none")).toBe(true);
    expect(anim.dot.some((n) => n.includes("ct-signal"))).toBe(true);
  });

  test("under reduced motion the dot is still and the train is drawn in place", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await at(page, 0);
    await expect(train(page)).toHaveAttribute("data-status", "arriving");
    const still = await page.evaluate(() => {
      const t = document.querySelector('[data-train="522"]')!;
      const ring = document.querySelector("[data-dot] *");
      return { anim: getComputedStyle(t).animationName, transition: getComputedStyle(t).transitionDuration, ring: ring ? getComputedStyle(ring).display : "none" };
    });
    expect(still).toEqual({ anim: "none", transition: "0s", ring: "none" });
  });

  test("with no live data: no train, no banner, and no claim that one is there", { tag: "@core" }, async ({ page }) => {
    await open(page, {});
    await at(page, 25_000);
    await expect(page.locator('[data-train][data-status]:not([data-status="next"])')).toHaveCount(0);
    await expect(page.locator("[data-dot]")).toHaveCount(0);
    // The timetable still outlines the next train, and says it is only scheduled.
    const next = page.locator('[data-status="next"]');
    if (await next.count()) await expect(next.first()).toContainText("scheduled");
    // The station's stream never answers here (503): the page says 511's times haven't come, not that 511 has none (#240).
    await expect(page.getByText("Live times from 511 haven’t reached the page yet, so no train is shown at the platforms.")).toBeVisible();
    await expect(page.getByText("No live times from 511 right now")).toHaveCount(0);
  });
});

const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
const CONTROLS = {
  back: 'a[aria-label="Caltrip home"]',
  shortcuts: 'nav[aria-label="Map views"]',
  sheet: 'section[class*="_sheet_"]',
  plan: '[role="img"][aria-labelledby$="-d"]',
  banners: '[role="status"]:has([data-dot])',
};

for (const size of SIZES) for (const scheme of ["light", "dark"] as const) {
  test.describe(`${size.name} ${size.width}×${size.height} ${scheme}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, colorScheme: scheme });
    test("each state: nothing overlaps, axe clean, Archivo loaded", async ({ page }) => {
      test.setTimeout(90_000);
      await open(page);
      for (const s of STATES) {
        await at(page, s.at);
        await expect(train(page)).toHaveAttribute("data-status", s.kind);
        const { seen, out } = await page.evaluate((controls) => {
          const boxes = Object.entries(controls).flatMap(([name, sel]) => {
            const el = document.querySelector(sel);
            const r = el?.getBoundingClientRect();
            return el && r && r.width && r.height ? [{ name, el, r }] : [];
          });
          const out: string[] = [];
          for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
            if (boxes[i].el.contains(boxes[j].el) || boxes[j].el.contains(boxes[i].el)) continue;
            const a = boxes[i].r, b = boxes[j].r;
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) out.push(`${boxes[i].name} × ${boxes[j].name}`);
          }
          return { seen: boxes.map((b) => b.name), out };
        }, CONTROLS);
        expect(seen).toEqual(expect.arrayContaining(["back", "shortcuts", "sheet", "plan", "banners"]));
        expect(out, `${s.kind}: overlapping`).toEqual([]);
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), s.kind).toEqual([]);
        expect(await page.evaluate(() => document.fonts.check('16px "Archivo"'))).toBe(true);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/station-${s.kind}-${size.width}-${scheme}.png` });
      }
    });
  });
}
