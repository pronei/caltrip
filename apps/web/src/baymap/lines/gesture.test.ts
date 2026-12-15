// @vitest-environment jsdom
// Size by gesture (WP31, item 4): ctrl and the wheel, a two-finger pinch (as touch events, as pointer events, or both
// at once as most browsers send it) and Safari's own gesture events each step the size once per gesture, about the
// point under the pointer or between the fingers; a wheel without ctrl and one finger are the page's; the region
// keeps a pinch from zooming the page, and the undo leaves it as it was.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachDrag, attachSizeGesture, DRAG_SLOP, PINCH_RATIO, QUIET_MS } from "./gesture";

let region: HTMLDivElement, step: ReturnType<typeof vi.fn<(dir: 1 | -1, at: { x: number; y: number }) => void>>, undo: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  region = document.createElement("div");
  document.body.append(region);
  step = vi.fn();
  undo = attachSizeGesture(region, { step });
});
afterEach(() => {
  undo();
  region.remove();
  vi.useRealTimers();
});

const wheel = (deltaY: number, o: WheelEventInit = {}) => {
  const e = new WheelEvent("wheel", { deltaY, ctrlKey: true, clientX: 300, clientY: 200, bubbles: true, cancelable: true, ...o });
  region.dispatchEvent(e);
  return e;
};
/** A touch event with these fingers down (jsdom has no Touch to build a TouchList from). */
const touch = (type: string, fingers: [number, number][]) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "touches", { value: fingers.map(([clientX, clientY]) => ({ clientX, clientY })) });
  region.dispatchEvent(e);
};
const pointer = (type: string, pointerId: number, x: number, y: number, pointerType = "touch") => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId, pointerType, clientX: x, clientY: y });
  region.dispatchEvent(e);
};
const safari = (type: string, scale: number, at = { clientX: 50, clientY: 60 }) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { scale, ...at });
  region.dispatchEvent(e);
  return e;
};

describe("size by gesture", () => {
  it("ctrl and the wheel step in when turned up, out when turned down, about the pointer, and never zoom the page", () => {
    const e = wheel(-100);
    expect(e.defaultPrevented).toBe(true);
    expect(step).toHaveBeenCalledWith(1, { x: 300, y: 200 });
    vi.advanceTimersByTime(QUIET_MS + 1);
    wheel(100, { clientX: 10, clientY: 20 });
    expect(step).toHaveBeenLastCalledWith(-1, { x: 10, y: 20 });
    expect(step).toHaveBeenCalledTimes(2);
  });

  it("a trackpad's pinch, many small ctrl-wheel deltas, is one step however long it goes on", () => {
    for (let i = 0; i < 6; i++) {
      wheel(-5);
      vi.advanceTimersByTime(16);
    }
    expect(step).not.toHaveBeenCalled();
    for (let i = 0; i < 60; i++) {
      wheel(-5);
      vi.advanceTimersByTime(16);
    }
    expect(step).toHaveBeenCalledTimes(1);
    // Still: the next pinch is a new gesture.
    vi.advanceTimersByTime(QUIET_MS + 1);
    for (let i = 0; i < 10; i++) wheel(5);
    expect(step).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenLastCalledWith(-1, expect.anything());
  });

  it("a wheel in lines (Firefox's notch) counts as the lines' pixels", () => {
    wheel(-3, { deltaMode: 1 });
    expect(step).toHaveBeenCalledWith(1, expect.anything());
  });

  it("a wheel without ctrl is the page's scroll", () => {
    const e = wheel(-300, { ctrlKey: false });
    expect(e.defaultPrevented).toBe(false);
    expect(step).not.toHaveBeenCalled();
  });

  it("two fingers apart step in once, about where they began between them; together step out", () => {
    touch("touchstart", [[100, 100], [200, 100]]);
    touch("touchmove", [[90, 100], [210, 100]]);
    expect(step).not.toHaveBeenCalled();
    touch("touchmove", [[60, 100], [240, 100]]);
    expect(step).toHaveBeenCalledWith(1, { x: 150, y: 100 });
    touch("touchmove", [[0, 100], [400, 100]]);
    expect(step).toHaveBeenCalledTimes(1);
    touch("touchend", []);
    touch("touchstart", [[100, 100], [300, 300]]);
    touch("touchmove", [[180, 180], [220, 220]]);
    expect(step).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenLastCalledWith(-1, { x: 200, y: 200 });
  });

  it("a pinch seen as pointer events steps the same, and seen both ways at once is still one step", () => {
    pointer("pointerdown", 1, 100, 100);
    pointer("pointerdown", 2, 200, 100);
    touch("touchstart", [[100, 100], [200, 100]]);
    pointer("pointermove", 1, 50, 100);
    pointer("pointermove", 2, 250, 100);
    touch("touchmove", [[50, 100], [250, 100]]);
    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(1, { x: 150, y: 100 });
    // The fingers lift as touch first and as pointers after: until both have, it is the same gesture.
    touch("touchend", []);
    pointer("pointermove", 1, 0, 100);
    expect(step).toHaveBeenCalledTimes(1);
    pointer("pointerup", 1, 0, 100);
    pointer("pointerup", 2, 250, 100);
    pointer("pointerdown", 3, 100, 100);
    pointer("pointerdown", 4, 300, 100);
    pointer("pointermove", 4, 180, 100);
    expect(step).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenLastCalledWith(-1, { x: 200, y: 100 });
  });

  it("one finger, or a mouse, is never a pinch", () => {
    touch("touchstart", [[100, 100]]);
    touch("touchmove", [[400, 100]]);
    pointer("pointerdown", 1, 100, 100, "mouse");
    pointer("pointerdown", 2, 300, 100, "pen");
    pointer("pointermove", 1, 600, 100, "mouse");
    expect(step).not.toHaveBeenCalled();
  });

  it("Safari's own pinch: its scale steps once, and the page doesn't zoom", () => {
    expect(safari("gesturestart", 1).defaultPrevented).toBe(true);
    expect(safari("gesturechange", PINCH_RATIO - 0.05).defaultPrevented).toBe(true);
    expect(step).not.toHaveBeenCalled();
    safari("gesturechange", PINCH_RATIO + 0.05);
    safari("gesturechange", 3);
    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(1, { x: 50, y: 60 });
    safari("gestureend", 3);
    safari("gesturestart", 1);
    safari("gesturechange", 0.5);
    expect(step).toHaveBeenLastCalledWith(-1, expect.anything());
  });

  it("the region keeps a pinch for the diagram, and the undo leaves it, and the wheel, as they were", () => {
    expect(region.style.touchAction).toBe("pan-x pan-y");
    undo();
    expect(region.style.touchAction).toBe("");
    const e = wheel(-100);
    expect(e.defaultPrevented).toBe(false);
    expect(step).not.toHaveBeenCalled();
    undo = attachSizeGesture(region, { step });
  });
});

// Dragging pans the region (the owner's review, 2026-12-15): a mouse or pen moved past DRAG_SLOP scrolls the region
// with it and its click is swallowed; a shorter move is a click; a finger is left to the browser's own scrolling.
describe("dragging the region", () => {
  let drag: () => void, inner: HTMLButtonElement, clicked: ReturnType<typeof vi.fn<() => void>>;
  beforeEach(() => {
    vi.useRealTimers();
    inner = document.createElement("button");
    region.append(inner);
    clicked = vi.fn<() => void>();
    region.addEventListener("click", clicked);
    drag = attachDrag(region);
    region.scrollLeft = 300;
    region.scrollTop = 200;
  });
  afterEach(() => drag());

  // The main button is held from the press until its release, as a browser says in `buttons`.
  const press = (type: string, x: number, y: number, pointerType = "mouse", at: EventTarget = inner, buttons = type === "pointerup" ? 0 : 1) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { pointerId: 7, pointerType, button: 0, buttons, clientX: x, clientY: y });
    at.dispatchEvent(e);
  };
  const click = () => inner.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

  it("says it can be dragged, and the undo takes that away", () => {
    expect(region.hasAttribute("data-drag")).toBe(true);
    drag();
    expect(region.hasAttribute("data-drag")).toBe(false);
    drag = attachDrag(region);
  });

  it("a press moved past the slop scrolls the region with the pointer, marks it dragging, and its click picks nothing", () => {
    press("pointerdown", 100, 100);
    press("pointermove", 100 + DRAG_SLOP + 20, 70);
    expect(region.hasAttribute("data-dragging")).toBe(true);
    expect(region.scrollLeft).toBe(300 - (DRAG_SLOP + 20));
    expect(region.scrollTop).toBe(230);
    press("pointerup", 100 + DRAG_SLOP + 20, 70);
    expect(region.hasAttribute("data-dragging")).toBe(false);
    click();
    expect(clicked).not.toHaveBeenCalled();
    // The next press and click are the rider's own.
    press("pointerdown", 10, 10);
    press("pointerup", 10, 10);
    click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("a press that moves less than the slop is still a click and scrolls nothing", () => {
    press("pointerdown", 100, 100);
    press("pointermove", 102, 103);
    press("pointerup", 102, 103);
    click();
    expect(region.scrollLeft).toBe(300);
    expect(region.hasAttribute("data-dragging")).toBe(false);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("a press released off the region ends there: a hover after it pans nothing, and the next press and click are the rider's", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    press("pointerdown", 100, 100);
    press("pointermove", 103, 100);
    // Released on a control outside the region, before the slop: only the window hears it.
    press("pointerup", 103, 100, "mouse", outside);
    press("pointermove", 100 + DRAG_SLOP + 40, 60, "mouse", inner, 0);
    expect(region.scrollLeft).toBe(300);
    expect(region.hasAttribute("data-dragging")).toBe(false);
    press("pointerdown", 10, 10);
    press("pointerup", 10, 10);
    click();
    expect(clicked).toHaveBeenCalledTimes(1);
    outside.remove();
  });

  it("a release nothing here heard (no button held on the next move) ends the press, and a new press replaces a stale one", () => {
    press("pointerdown", 100, 100);
    press("pointermove", 100 + DRAG_SLOP + 40, 60, "mouse", inner, 0);
    expect(region.scrollLeft).toBe(300);
    expect(region.hasAttribute("data-dragging")).toBe(false);
    // A stale press (its release never came) gives way to the next one, which drags from where it began.
    press("pointerdown", 100, 100);
    press("pointerdown", 200, 200);
    press("pointermove", 200 + DRAG_SLOP + 10, 200);
    expect(region.scrollLeft).toBe(300 - (DRAG_SLOP + 10));
    press("pointerup", 200 + DRAG_SLOP + 10, 200);
    expect(region.hasAttribute("data-dragging")).toBe(false);
  });

  it("a finger is the browser's to scroll, and a link held and moved is never dragged off as a link", () => {
    press("pointerdown", 100, 100, "touch");
    press("pointermove", 160, 160, "touch");
    expect(region.scrollLeft).toBe(300);
    const d = new Event("dragstart", { bubbles: true, cancelable: true });
    inner.dispatchEvent(d);
    expect(d.defaultPrevented).toBe(true);
  });
});
