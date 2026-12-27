// WCAG 2.2 · 2.4.11 Focus Not Obscured (Minimum), #130: below 960px the TabBar is fixed to the bottom of the screen,
// and a control the keyboard reaches must never end up entirely behind it. This tabs through each page the issue
// names at 390×844, a phone, and checks every focused control against the bar. (From 960px the bar is the top nav and
// covers nothing.) Live data is the e2e fixtures' (none: the 503 answer, so the timetable fills the pages) and the
// clock is a weekday evening inside the committed timetable, so Plan has the same rows on any day.
import { expect, test, type Page } from "@playwright/test";
import { EVENING, routeLive } from "./live";

const PHONE = { width: 390, height: 844 };
const ROUTES = ["/stations/", "/stations/?q=stanford", "/plan/", "/plan/?from=palo-alto", "/stations/palo-alto/", "/stations/san-jose-diridon/"];

type Hidden = { step: number; control: string; top: number; bottom: number; barTop: number };

/** Hydrate every island (they hydrate on view) so the page doesn't change height under the sweep, then go back to the top. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    scrollTo(0, 0);
  });
  await expect.poll(() => page.locator("astro-island[ssr]").count(), { timeout: 15_000 }).toBe(0);
  await page.waitForTimeout(300);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** Tab through the page once and return each focused control that sits wholly in the bar's area. */
async function sweep(page: Page): Promise<{ steps: number; hidden: Hidden[] }> {
  const hidden: Hidden[] = [];
  const seen = new Set<string>();
  await page.evaluate(() => document.body.focus());
  let steps = 0;
  for (; steps < 500; steps++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const bar = document.querySelector("nav.tabbar")!.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("href") || el.tagName).replace(/\s+/g, " ").trim().slice(0, 50);
      return { id: `${el.tagName}|${label}|${Math.round(r.left)}|${Math.round(r.top + scrollY)}`, label, inBar: el.closest("nav.tabbar") !== null, top: r.top, bottom: r.bottom, empty: r.width === 0 || r.height === 0, barTop: bar.top };
    });
    if (!at) break; // focus left the page: the sweep is complete
    if (seen.has(at.id)) break; // wrapped around
    seen.add(at.id);
    if (at.inBar || at.empty) continue;
    // Fully hidden: the control's top edge is at or below the bar's top (the bar runs to the bottom of the screen).
    if (at.top >= at.barTop - 0.5) hidden.push({ step: steps, control: at.label, top: at.top, bottom: at.bottom, barTop: at.barTop });
  }
  return { steps, hidden };
}

test.describe("focus is never entirely under the bottom tab bar, 390×844 (#130)", () => {
  for (const route of ROUTES) {
    test(route, { tag: ["/stations/", "/plan/?from=palo-alto"].includes(route) ? "@core" : [] }, async ({ page }) => {
      test.setTimeout(120_000);
      await page.clock.setFixedTime(EVENING);
      await routeLive(page);
      await page.setViewportSize(PHONE);
      await page.goto(route);
      await settle(page);
      const { steps, hidden } = await sweep(page);
      expect(steps, "the sweep reached controls").toBeGreaterThan(10);
      expect(hidden, `controls entirely under the bar (bar top ${hidden[0]?.barTop}px)`).toEqual([]);
    });
  }
});
