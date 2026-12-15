// Lines' browser tests' shared steps (map-lines.spec.ts, map-lines-live.spec.ts).
import { expect, type Page } from "@playwright/test";

/**
 * Presses a station's painted mark as a rider does: the region scrolled (at once) so the station's place in the model
 * sits in the middle of the part of it that shows (clear of its controls, and of the desktop pane or the phone's
 * sheet), then the pointer at that point, mapped from the drawing's user units by the SVG's own matrix. What is under
 * the pointer there must be the station's mark (its own shape, or a train's target over it that hands the press on,
 * lines/Trains.tsx › stationUnder), never a train's own drawn mark or a name. A locator's click would wait for ever on
 * a stop a train's 44px target covers. `where`: "name" presses its name instead, and "off" a point 12px off its mark
 * across its line, which must be its 44px target (board 23: the name and the target are the station's).
 */
export async function pressStation(page: Page, id: string, where: "mark" | "name" | "off" = "mark") {
  const at = await page.locator("[data-lines-region]").evaluate(async (region, [id, where]) => {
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
    let p: { x: number; y: number } = point();
    if (where === "name") {
      // The middle of its name's second letter (the name is drawn level, one or more lines).
      const text = region.querySelector<SVGTextElement>(`[data-name-of="${CSS.escape(id)}"]`)!;
      const e = text.getExtentOfChar(1);
      p = new DOMPoint(e.x + e.width / 2, e.y + e.height / 2).matrixTransform(text.getScreenCTM()!);
    } else if (where === "off") {
      // 12px off the middle of its painted mark, the first way (right, left, down, up) where that is off the paint.
      const g = region.querySelector(`[data-station="${CSS.escape(id)}"], [data-join~="${CSS.escape(id)}"]`)!;
      const paint = [...g.querySelectorAll<SVGGraphicsElement>("path, circle")].map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
      const mid = { x: (Math.min(...paint.map((r) => r.left)) + Math.max(...paint.map((r) => r.right))) / 2, y: (Math.min(...paint.map((r) => r.top)) + Math.max(...paint.map((r) => r.bottom))) / 2 };
      const offPaint = (q: { x: number; y: number }) => !document.elementsFromPoint(q.x, q.y).some((el) => el.closest("[data-station]") === g && !el.closest("[data-hit]"));
      p = [[12, 0], [-12, 0], [0, 12], [0, -12]].map(([dx, dy]) => ({ x: mid.x + dx!, y: mid.y + dy! })).find(offPaint) ?? { x: mid.x + 12, y: mid.y };
    }
    const stack = document.elementsFromPoint(p.x, p.y);
    // A train's target over it hands a press outside the train's own drawn parts to what is below.
    const own = stack[0]?.closest("[data-dot], [data-chip], [data-part], [data-host]");
    const below = own ? null : stack.find((el) => !el.closest("[data-trains]"));
    // The press's own mark: the painted shape (never the target, which would hide a missed mark), its target 12px off
    // it, or its name.
    const name = below?.closest("[data-name-of]")?.getAttribute("data-name-of");
    const hit = name ? region.querySelector(`[data-station="${CSS.escape(name)}"]`) : below?.closest("[data-station]");
    const fits = where === "name" ? Boolean(name) : where === "off" ? Boolean(below?.closest("[data-hit]")) : Boolean(hit && !below!.closest("[data-hit]"));
    return { x: p.x, y: p.y, under: hit && fits ? [hit.getAttribute("data-station"), ...(hit.getAttribute("data-join") ?? "").split(" ")] : [] };
  }, [id, where] as const);
  expect(at.under, `${id}'s ${where === "mark" ? "painted mark" : where === "name" ? "name" : "target, 12px off its mark,"} is what the pointer presses`).toContain(id);
  await page.mouse.click(at.x, at.y);
}
