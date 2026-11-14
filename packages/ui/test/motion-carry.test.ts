import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brake, carry, EASE } from "../src/lib/motion";

const proto = HTMLElement.prototype as unknown as { animate?: unknown; getBoundingClientRect: unknown };
const g = globalThis as unknown as Record<string, unknown>;
let animate: ReturnType<typeof vi.fn>;
let reduced: boolean;
let hadAnimate: boolean;
let origAnimate: unknown;
let origRect: unknown;
let origMatchMedia: unknown;
let origGetComputedStyle: unknown;
let n = 0;
const key = (s: string) => `${s}-${n++}`;

const rects = new WeakMap<HTMLElement, { x: number; y: number; w: number; h: number }>();
const rectOnly = (e: HTMLElement, x: number, y: number, w = 40, h = 20) => rects.set(e, { x, y, w, h });
const offsets = (e: HTMLElement, x: number, y: number, parent: unknown = null) => {
  Object.defineProperty(e, "offsetLeft", { value: x, configurable: true });
  Object.defineProperty(e, "offsetTop", { value: y, configurable: true });
  Object.defineProperty(e, "offsetParent", { value: parent, configurable: true });
};
// Layout moved: the rect and the offsets agree.
const place = (e: HTMLElement, x: number, y: number, w = 40, h = 20) => {
  rectOnly(e, x, y, w, h);
  offsets(e, x, y, (e as unknown as { offsetParent: unknown }).offsetParent);
};
let computed: Record<string, string>;
let anims: { cancel: ReturnType<typeof vi.fn>; playState: string }[];
const el = () => document.createElement("div");

beforeEach(() => {
  hadAnimate = "animate" in proto;
  origAnimate = proto.animate;
  origRect = proto.getBoundingClientRect;
  origMatchMedia = g.matchMedia;
  origGetComputedStyle = g.getComputedStyle;
  reduced = false;
  anims = [];
  animate = vi.fn(() => {
    const a = { cancel: vi.fn(() => void (a.playState = "idle")), playState: "running", addEventListener: vi.fn() };
    anims.push(a);
    return a;
  });
  proto.animate = animate;
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const r = rects.get(this) ?? { x: 0, y: 0, w: 0, h: 0 };
    return { x: r.x, y: r.y, left: r.x, top: r.y, width: r.w, height: r.h, right: r.x + r.w, bottom: r.y + r.h };
  };
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  computed = { transform: "none" };
  g.getComputedStyle = () => computed;
  vi.stubGlobal("scrollX", 0);
  vi.stubGlobal("scrollY", 0);
});

afterEach(() => {
  if (hadAnimate) proto.animate = origAnimate;
  else delete proto.animate;
  proto.getBoundingClientRect = origRect;
  g.matchMedia = origMatchMedia;
  g.getComputedStyle = origGetComputedStyle;
  vi.unstubAllGlobals();
});

describe("carry", () => {
  it("returns null the first time a key is seen", () => {
    const e = el();
    place(e, 0, 100);
    expect(carry(e, key("time"))).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("glides from where the key was last seen", () => {
    const k = key("time");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 300);
    expect(carry(e, k)).not.toBeNull();
    expect(animate).toHaveBeenCalledWith(
      [{ transform: "translate(0px, -200px)" }, { transform: "none" }],
      { duration: brake(200), easing: `cubic-bezier(${EASE.glide.join(", ")})` },
    );
    expect(brake(200)).toBe(318);
  });

  it("a different element with the same key carries from the first one's place", () => {
    const k = key("row");
    const a = el();
    const b = el();
    place(a, 10, 100);
    carry(a, k);
    place(b, 50, 160);
    carry(b, k);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(-40px, -60px)" });
  });

  it("carries two keys in the same frame independently", () => {
    const k1 = key("a");
    const k2 = key("b");
    const a = el();
    const b = el();
    place(a, 0, 0);
    place(b, 0, 50);
    carry(a, k1);
    carry(b, k2);
    place(a, 0, 10);
    place(b, 0, 80);
    carry(a, k1);
    carry(b, k2);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(0px, -10px)" });
    expect(animate.mock.calls[1][0][0]).toEqual({ transform: "translate(0px, -30px)" });
  });

  it("does not animate a move that scrolling explains", () => {
    const k = key("scroll");
    const e = el();
    place(e, 0, 300);
    carry(e, k);
    vi.stubGlobal("scrollY", 150);
    rectOnly(e, 0, 150);
    expect(carry(e, k)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not animate a move of under 1px", () => {
    const k = key("tiny");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 100.5);
    expect(carry(e, k)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });



  const flying = (k: string) => {
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 300);
    carry(e, k);
    return e;
  };
  const midFlight = { transform: "matrix(1, 0, 0, 1, 0, -120)" };

  it("forgets an element that is hidden, so it does not glide from a stale place when it comes back", () => {
    const k = key("hidden");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 400, 0, 0);
    expect(carry(e, k)).toBeNull();
    place(e, 0, 400);
    expect(carry(e, k)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    place(e, 0, 430);
    expect(carry(e, k)).not.toBeNull();
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(0px, -30px)" });
  });

  it("quiet records the new place without starting or cancelling anything", () => {
    const k = key("quiet");
    const e = flying(k);
    expect(animate).toHaveBeenCalledTimes(1);
    place(e, 0, 500);
    expect(carry(e, k, true)).toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(anims[0].cancel).not.toHaveBeenCalled();
    // The quiet call took the new place as the record: nothing has moved since.
    expect(carry(e, k)).toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("a height change above a positioned list is not a move", () => {
    const k = key("outside");
    const list = document.createElement("ul");
    const e = el();
    offsets(e, 0, 40, list);
    rectOnly(e, 0, 240);
    carry(e, k);
    // A banner above the list grew by 60px: the row's rect moved, its offsets inside the list did not.
    rectOnly(e, 0, 300);
    expect(carry(e, k)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("ignores a re-render while its own glide is in flight, and the next one after it", () => {
    const k = key("fly");
    const e = flying(k);
    expect(animate).toHaveBeenCalledTimes(1);
    computed = midFlight;
    rectOnly(e, 0, 180);
    expect(carry(e, k)).toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(anims[0].cancel).not.toHaveBeenCalled();
    computed = { transform: "none" };
    rectOnly(e, 0, 300);
    expect(carry(e, k)).toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("continues from the visual position when layout changes mid-flight", () => {
    const k = key("retarget");
    const e = flying(k);
    computed = midFlight;
    offsets(e, 0, 500);
    rectOnly(e, 0, 380);
    expect(carry(e, k)).not.toBeNull();
    expect(anims[0].cancel).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[1][0]).toEqual([{ transform: "translate(0px, -320px)" }, { transform: "none" }]);
    expect(animate.mock.calls[1][1].duration).toBe(brake(320));
  });

  it("a fixed element does not glide when the window scrolls", () => {
    const k = key("fixed");
    const e = el();
    place(e, 0, 300);
    carry(e, k);
    vi.stubGlobal("scrollY", 400);
    expect(carry(e, k)).toBeNull();
  });

  it("scrolling a container is not a move", () => {
    const k = key("container");
    const e = el();
    place(e, 0, 300);
    carry(e, k);
    rectOnly(e, 0, 100);
    expect(carry(e, k)).toBeNull();
  });

  it("falls back to document positions when the offsetParent changed", () => {
    const k = key("reparent");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    offsets(e, 0, 0, document.body);
    rectOnly(e, 0, 250);
    carry(e, k);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(0px, -150px)" });
  });

  it("under reduced motion records the new place and is instant: no animation, no transform", () => {
    reduced = true;
    const k = key("calm");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 300);
    expect(carry(e, k)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(e.style.transform).toBe("");
    // The place was recorded: with motion back on, the next move glides from 300, not 100.
    reduced = false;
    place(e, 0, 330);
    carry(e, k);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(0px, -30px)" });
  });
});
