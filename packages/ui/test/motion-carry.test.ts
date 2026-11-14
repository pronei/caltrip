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
const place = (e: HTMLElement, x: number, y: number, w = 40, h = 20) => rects.set(e, { x, y, w, h });
const el = () => document.createElement("div");

beforeEach(() => {
  hadAnimate = "animate" in proto;
  origAnimate = proto.animate;
  origRect = proto.getBoundingClientRect;
  origMatchMedia = g.matchMedia;
  origGetComputedStyle = g.getComputedStyle;
  reduced = false;
  animate = vi.fn(() => ({ cancel: vi.fn(), playState: "running", addEventListener: vi.fn() }));
  proto.animate = animate;
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const r = rects.get(this) ?? { x: 0, y: 0, w: 0, h: 0 };
    return { x: r.x, y: r.y, left: r.x, top: r.y, width: r.w, height: r.h, right: r.x + r.w, bottom: r.y + r.h };
  };
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  g.getComputedStyle = () => ({ transform: "none" });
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
    place(e, 0, 150);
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

  it("records nothing for a zero-size rect", () => {
    const k = key("hidden");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 400, 0, 0);
    expect(carry(e, k)).toBeNull();
    place(e, 0, 130);
    carry(e, k);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translate(0px, -30px)" });
  });

  it("under reduced motion becomes an opacity change of 180ms with no transform", () => {
    reduced = true;
    const k = key("calm");
    const e = el();
    place(e, 0, 100);
    carry(e, k);
    place(e, 0, 300);
    carry(e, k);
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    expect(e.style.transform).toBe("");
  });
});
