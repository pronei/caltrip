// Canvas parity (WP23, Task 15): one picture per screen board of the Claude Design canvas "Map pane" (boards 1 to 28,
// 47 to 60 and 62 to 65 in docs/design/map-pane/), taken from the built page at the board's own size and theme and in
// its state, for docs/handoff/map-pane.md to set beside the board. Runs only with PARITY=1:
//   PUBLIC_E2E=1 PUBLIC_LIVE_URL=http://live.test pnpm build
//   PARITY=1 pnpm --filter @caltrip/web exec playwright test map-parity
// The page's clock is the canvas's moment, 5:57 PM on Tuesday, Dec 1, 2026, and the live service answers with
// fixtures/boards-network.json: a network view for that minute and two stations' connections, hand-made to echo the
// canvas. It is ILLUSTRATIVE (its `_illustrative` field says how): Caltrain's places are the timetable's, but which
// trains 511 reported and when, and every other system's trains and times, are made up, as on the canvas.
// The pictures are taken with motion on, as the boards are drawn (with reduced motion the picked card's heading says
// "Following"). Boards 53 to 58 draw a card for a train under the pointer, which issue #205 builds: their rows rest the
// pointer on that train and take no picture of their own, since the map then looks as boards 1 and 2 do (the handoff
// shows those). The test asserts only that each picture was taken with Archivo loaded.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import boards from "./fixtures/boards-network.json" with { type: "json" };
import { EVENING, LIVE, routeLive } from "./live";

test.skip(!process.env.PARITY, "parity pictures: PARITY=1");

const OUT = new URL("../../../docs/handoff/map-pane/", import.meta.url);
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
type LngLat = [number, number];
type W = Window & { __caltripTrains(): { id: string; at: LngLat }[]; __caltripMap: { isMoving(): boolean; jumpTo(o: object): void; project(p: LngLat): { x: number; y: number }; getContainer(): HTMLElement } };
const shell = '[class*="_shell_"]';
/** The Berkeley and Oakland hills, BART's tunnel to Orinda in the middle: no Caltrain station on screen (boards 59 to 65). */
const HILLS = { center: [-122.212, 37.853] as LngLat, zoom: 12.3 };

type Step = (page: Page) => Promise<void>;
/** The pointer off anything it could hover: the map's left edge. */
const park = (page: Page) => page.mouse.move(1, page.viewportSize()!.height / 2);

/**
 * routeLive answers a stream with one snapshot and ends it, and a stream that ends reads as stale ("Stale · 8 s"). For
 * the pictures the page's EventSource for the live service reads /now/<topic> once and stays open, as the service's
 * stream does between updates (map-badge.spec.ts holds its streams the same way).
 */
async function holdStreams(page: Page) {
  await page.addInitScript((live) => {
    const Real = window.EventSource;
    class Held extends EventTarget {
      readyState = 0;
      onopen: ((e: Event) => void) | null = null;
      onerror: ((e: Event) => void) | null = null;
      constructor(url: string) {
        super();
        fetch(url.replace("/sse/", "/now/").replace(/\?.*$/, "")).then(async (res) => {
          if (!res.ok) {
            this.readyState = 2;
            this.onerror?.(new Event("error"));
            return;
          }
          this.readyState = 1;
          this.onopen?.(new Event("open"));
          this.dispatchEvent(new MessageEvent("snapshot", { data: await res.text(), lastEventId: "1" }));
        });
      }
      close() {
        this.readyState = 2;
      }
    }
    (window as unknown as { EventSource: unknown }).EventSource = function (url: string) {
      return url.startsWith(live) ? new Held(url) : new Real(url);
    };
  }, LIVE);
}
type Row = { n: number; name: string; size: typeof DESK; path: string; steps?: Step[]; sameAs?: number };

async function settled(page: Page) {
  await page.waitForSelector(`${shell}[class*="_ready_"]`, { timeout: 30_000 });
  await page.waitForFunction(() => !(window as unknown as W).__caltripMap.isMoving());
  // Every animation has landed but the picked badge's Signal pulse, which loops.
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity).length)).toBe(0);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

const half: Step = async (page) => {
  await page.getByRole("button", { name: "Show more of the sheet" }).first().click();
  await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
  await park(page);
};
const full: Step = async (page) => {
  await half(page);
  // Landed first: a click on the handle while it rises makes Playwright scroll the map's frame to it.
  await settled(page);
  await page.getByRole("button", { name: "Show the whole sheet" }).click();
  await expect(page.locator(shell)).toHaveAttribute("data-sheet", "full");
  await park(page);
};
const away: Step = async (page) => {
  await page.getByRole("button", { name: /^Hide panel/ }).click();
  await expect(page.locator("#map-pane")).toHaveAttribute("inert", "");
  await park(page);
};
const hills: Step = async (page) => {
  // As the rider's own move (an input event behind it), so the camera stops following Bay.
  await page.evaluate((c) => (window as unknown as { __caltripMap: { jumpTo(o: object, e: object): void } }).__caltripMap.jumpTo(c, { originalEvent: new WheelEvent("wheel") }), HILLS);
  await expect(page.getByRole("navigation", { name: "Map views" }).getByRole("link", { name: "Area", exact: true })).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator(shell)).toHaveAttribute("data-shortcut", "");
};
/**
 * Board 51: the pane scrolled to On the map, a card open, the pointer resting on the next head. The board drew
 * Caltrain's key open and BART's peeking. Since the owner's review of 2026-12-15 pointing opens nothing, an opened card
 * holds only its lines' chips and Caltrain (one line) has none to open, its marks being in the Key under the cards: so
 * BART's card is open and VTA's, pointed at, stays closed.
 */
const systems: Step = async (page) => {
  await page.locator("#bay-systems").evaluate((h) => h.scrollIntoView({ block: "start" }));
  const head = (id: string) => page.locator(`[data-system-card="${id}"] button[aria-expanded]`);
  await head("bart").click();
  await expect(page.locator('[data-system-card="bart"]')).toHaveAttribute("data-state", "open");
  await page.mouse.move(700, 450);
  await settled(page);
  await head("vta").hover();
  await page.waitForTimeout(300);
  await expect(page.locator('[data-system-card="vta"]')).toHaveAttribute("data-state", "rest");
};
/** Board 62: the Systems button, then BART's card opened (a tap opens it). */
const phoneSystems: Step = async (page) => {
  await page.locator("button[data-systems-button]").click();
  await expect(page.locator(shell)).toHaveAttribute("data-sheet", "half");
  await settled(page);
  await page.locator('[data-system-card="bart"] button[aria-expanded]').click();
  await expect(page.locator('[data-system-card="bart"]')).toHaveAttribute("data-state", "open");
  await park(page);
};
/** Boards 53 to 58: the pointer resting on a train's mark (the card it would open is #205's). */
const pointAt = (id: string): Step => async (page) => {
  const at = await page.evaluate((id) => {
    const w = window as unknown as W;
    const d = id === "bart" ? w.__caltripTrains().find((t) => t.id.startsWith("bart:1973213")) : w.__caltripTrains().find((t) => t.id === id);
    if (!d) return null;
    const box = w.__caltripMap.getContainer().getBoundingClientRect(), p = w.__caltripMap.project(d.at);
    return { x: box.left + p.x, y: box.top + p.y };
  }, id);
  expect(at, `${id} is drawn`).not.toBeNull();
  await page.mouse.move(at!.x, at!.y);
  await page.waitForTimeout(300);
};

const PICK_522 = "/map/?train=522";
const PICK_BART = "/map/?train=bart%3Acanvas-green";
/** The screen boards, light first; each dark twin is the next number. */
const ROWS: Row[] = [
  { n: 1, name: "Main", size: DESK, path: "/map/" },
  { n: 3, name: "DeskPicked", size: DESK, path: PICK_522 },
  { n: 5, name: "DeskMillbrae", size: DESK, path: "/map/millbrae/" },
  { n: 7, name: "DeskDiridon", size: DESK, path: "/map/san-jose-diridon/" },
  { n: 9, name: "DeskPaloAlto", size: DESK, path: "/map/palo-alto/" },
  { n: 11, name: "PhoneBayPeek", size: PHONE, path: "/map/" },
  { n: 13, name: "PhoneBayHalf", size: PHONE, path: "/map/", steps: [half] },
  { n: 15, name: "PhoneBayFull", size: PHONE, path: "/map/", steps: [full] },
  { n: 17, name: "PhonePickedPeek", size: PHONE, path: PICK_522 },
  { n: 19, name: "PhonePickedHalf", size: PHONE, path: PICK_522, steps: [half] },
  { n: 21, name: "PhoneDiridonHalf", size: PHONE, path: "/map/san-jose-diridon/", steps: [half] },
  { n: 23, name: "PhoneMillbraePeek", size: PHONE, path: "/map/millbrae/" },
  { n: 25, name: "PhoneMillbraeHalf", size: PHONE, path: "/map/millbrae/", steps: [half] },
  { n: 27, name: "PhoneOtherHalf", size: PHONE, path: PICK_BART, steps: [half] },
  { n: 47, name: "DeskClosed", size: DESK, path: "/map/", steps: [away] },
  { n: 49, name: "DeskClosedPicked", size: DESK, path: PICK_522, steps: [away] },
  { n: 51, name: "DeskSystems", size: DESK, path: "/map/", steps: [systems] },
  { n: 53, name: "DeskHover", size: DESK, path: "/map/", steps: [pointAt("150")], sameAs: 1 },
  { n: 55, name: "DeskHoverEdge", size: DESK, path: "/map/", steps: [pointAt("153")], sameAs: 1 },
  { n: 57, name: "DeskHoverBusy", size: DESK, path: "/map/", steps: [pointAt("bart")], sameAs: 1 },
  { n: 59, name: "DeskNoStation", size: DESK, path: "/map/", steps: [hills] },
  { n: 62, name: "PhoneSystems", size: PHONE, path: "/map/", steps: [phoneSystems] },
  { n: 64, name: "PhoneNoStation", size: PHONE, path: "/map/", steps: [hills] },
];
const DARK: Record<string, string> = { Main: "DeskBayDark" };
const pad = (n: number) => String(n).padStart(2, "0");

for (const row of ROWS) for (const theme of ["light", "dark"] as const) {
  const n = theme === "light" ? row.n : row.n + 1;
  const name = theme === "light" ? row.name : DARK[row.name] ?? `${row.name}Dark`;
  test.describe(`board ${n}`, () => {
    test.use({ viewport: row.size, colorScheme: theme, reducedMotion: "no-preference" });

    test(`${pad(n)}-${name}`, async ({ page }) => {
      await page.clock.install({ time: EVENING });
      await holdStreams(page);
      await routeLive(page, boards as unknown as Record<string, unknown>);
      await page.goto(row.path);
      await settled(page);
      for (const step of row.steps ?? []) await step(page);
      await settled(page);
      // Nothing scrolled the map's frame (a page never does; a test's click on a moving control can).
      expect(await page.locator(shell).evaluate((e) => e.scrollTop)).toBe(0);
      expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded")), "Archivo loaded").toBe(true);
      if (row.sameAs) return;
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: new URL(`${pad(n)}-${name}.png`, OUT).pathname });
    });
  });
}
