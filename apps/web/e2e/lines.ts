// Lines' browser tests' shared steps (map-lines.spec.ts, map-lines-live.spec.ts).
import { expect, type Page } from "@playwright/test";

/**
 * Presses a station's painted mark as a rider does: the region scrolled (at once) so the station's place in the model
 * sits in the middle of the part of it that shows (clear of its controls, and of the desktop pane or the phone's
 * sheet), then the pointer at that point, mapped from the drawing's user units by the SVG's own matrix. What is under
 * the pointer there must be the station's mark (its own shape, or a train's target over it that hands the press on,
 * lines/Trains.tsx › stationUnder), never a train's own drawn mark or a name. A locator's click would wait for ever on
 * a stop a train's 44px target covers.
 */
export async function pressStation(page: Page, id: string) {
  const at = await page.locator("[data-lines-region]").evaluate(async (region, id) => {
    const m = (await (await fetch("/map/diagram.json")).json()) as { stations: { id: string; x: number; y: number }[] };
    const st = m.stations.find((s) => s.id === id)!;
    const svg = region.querySelector<SVGSVGElement>("[data-diagram] > svg")!;
    const point = () => new DOMPoint(st.x, st.y).matrixTransform(svg.getScreenCTM()!);
    const r = region.getBoundingClientRect();
    const v = { left: r.left + 16, top: r.top + 72, right: r.right - 72, bottom: r.bottom - 88 };
    const sheet = document.querySelector("#map-pane > *")?.getBoundingClientRect();
    if (sheet && sheet.width && sheet.height && sheet.left < r.right && sheet.right > r.left && sheet.top < r.bottom) {
      if (sheet.top > r.top + 8) v.bottom = Math.min(v.bottom, sheet.top - 16);
      else if (sheet.left <= r.left + 8) v.left = Math.max(v.left, sheet.right + 16);
      else v.right = Math.min(v.right, sheet.left - 16);
    }
    const p0 = point();
    region.scrollTo({ left: region.scrollLeft + p0.x - (v.left + v.right) / 2, top: region.scrollTop + p0.y - (v.top + v.bottom) / 2, behavior: "instant" });
    const p = point();
    const stack = document.elementsFromPoint(p.x, p.y);
    // A train's target over it hands a press outside the train's own drawn parts to what is below.
    const own = stack[0]?.closest("[data-dot], [data-chip], [data-part], [data-host]");
    const below = own ? null : stack.find((el) => !el.closest("[data-trains]"));
    const hit = below?.closest("[data-station]");
    return { x: p.x, y: p.y, under: hit && !below!.closest("[data-hit]") ? [hit.getAttribute("data-station"), ...(hit.getAttribute("data-join") ?? "").split(" ")] : [] };
  }, id);
  expect(at.under, `${id}'s painted mark is what the pointer presses`).toContain(id);
  await page.mouse.click(at.x, at.y);
}
