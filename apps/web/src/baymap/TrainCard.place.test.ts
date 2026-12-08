import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardIntent, CLEAR_PX, GAP_PX, LINGER_MS, placeCard, REST_MS, type Rect } from "./TrainCard.place";

// A 1440 × 900 map with the pane open: the visible map is left of the pane (1040) and below the header (92), the
// controls column at its right edge and the shortcuts at its foot, as on the canvas's board 53.
const bounds: Rect = { left: 0, top: 0, right: 1040, bottom: 900 };
const header: Rect = { left: 12, top: 12, right: 1028, bottom: 80 };
const column: Rect = { left: 980, top: 76, right: 1024, bottom: 272 };
const shortcuts: Rect = { left: 388, top: 840, right: 652, bottom: 884 };
const avoid = [header, column, shortcuts];
const card = { width: 296, height: 260 };
const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const rectOf = (p: { x: number; y: number }): Rect => ({ left: p.x, top: p.y, right: p.x + card.width, bottom: p.y + card.height });

describe("placeCard", () => {
  it("sits right of the train, 16 px off, centred on it", () => {
    expect(placeCard({ mark: { x: 400, y: 500 }, ...card, bounds, avoid })).toEqual({ x: 400 + GAP_PX, y: 500 - 130, side: "right" });
  });

  it("flips left near the controls and the pane", () => {
    const p = placeCard({ mark: { x: 900, y: 400 }, ...card, bounds, avoid })!;
    expect(p.side).toBe("left");
    expect(p.x + card.width).toBe(900 - GAP_PX);
  });

  it("slides up off the shortcuts and down off the header, and never covers what it avoids", () => {
    for (const mark of [{ x: 300, y: 860 }, { x: 500, y: 100 }, { x: 960, y: 120 }, { x: 20, y: 880 }, { x: 1020, y: 880 }]) {
      const p = placeCard({ mark, ...card, bounds, avoid })!;
      const r = rectOf(p);
      for (const a of avoid) expect(overlaps(r, a), `${JSON.stringify(mark)} covers ${JSON.stringify(a)}`).toBe(false);
      expect(r.left).toBeGreaterThanOrEqual(bounds.left + CLEAR_PX);
      expect(r.right).toBeLessThanOrEqual(bounds.right - CLEAR_PX);
      expect(r.top).toBeGreaterThanOrEqual(CLEAR_PX);
      expect(r.bottom).toBeLessThanOrEqual(bounds.bottom - CLEAR_PX);
      // Never over its own train.
      expect(mark.x >= r.left && mark.x <= r.right && mark.y >= r.top && mark.y <= r.bottom).toBe(false);
    }
  });

  it("over a busy stretch, the side with fewer marks", () => {
    const marks = [{ x: 480, y: 500 }, { x: 520, y: 520 }, { x: 600, y: 480 }];
    expect(placeCard({ mark: { x: 400, y: 500 }, ...card, bounds, avoid, marks })!.side).toBe("left");
    expect(placeCard({ mark: { x: 400, y: 500 }, ...card, bounds, avoid, marks: [] })!.side).toBe("right");
  });

  it("stays on its side until that side would take it onto something", () => {
    // Moving right toward the pane: at 720 the card's right edge is 8 px from it, inside the 12 px it keeps clear.
    const near = { mark: { x: 720, y: 600 }, ...card, bounds, avoid };
    expect(placeCard(near)!.side).toBe("left");
    expect(placeCard({ ...near, was: "right" })!.side).toBe("right");
    expect(rectOf(placeCard({ ...near, was: "right" })!).right).toBeLessThan(bounds.right);
    // At 730 it would reach the pane: it flips.
    expect(placeCard({ ...near, mark: { x: 730, y: 600 }, was: "right" })!.side).toBe("left");
  });

  it("hides with its train outside the visible map", () => {
    expect(placeCard({ mark: { x: 1200, y: 400 }, ...card, bounds, avoid })).toBeNull();
    expect(placeCard({ mark: { x: 1000, y: 200 }, ...card, bounds, avoid })).toBeNull(); // under the controls
  });
});

describe("CardIntent", () => {
  let shown: (string | null)[];
  let intent: CardIntent;
  beforeEach(() => {
    vi.useFakeTimers();
    shown = [];
    intent = new CardIntent((id) => shown.push(id));
  });
  afterEach(() => vi.useRealTimers());

  it("shows after a 150 ms rest, not before", () => {
    intent.hover("150");
    vi.advanceTimersByTime(REST_MS - 1);
    expect(shown).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(shown).toEqual(["150"]);
  });

  it("a pass over a train shows nothing", () => {
    intent.hover("150");
    vi.advanceTimersByTime(80);
    intent.hover(null);
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([]);
  });

  it("train to train at once; leaving hides it after 300 ms; the card keeps it", () => {
    intent.hover("150");
    vi.advanceTimersByTime(REST_MS);
    intent.hover("bart:1");
    expect(shown).toEqual(["150", "bart:1"]);
    intent.hover(null);
    vi.advanceTimersByTime(LINGER_MS - 10);
    intent.card(true);
    vi.advanceTimersByTime(2000);
    expect(shown).toEqual(["150", "bart:1"]);
    intent.card(false);
    vi.advanceTimersByTime(LINGER_MS);
    expect(shown).toEqual(["150", "bart:1", null]);
  });

  it("focus shows and hides at once", () => {
    intent.focus("522");
    intent.focus(null);
    expect(shown).toEqual(["522", null]);
  });
});
