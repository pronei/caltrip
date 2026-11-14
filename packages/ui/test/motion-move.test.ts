import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { move, tick } from "../src/lib/motion";

type FakeAnim = {
  cancel: ReturnType<typeof vi.fn>;
  finished: Promise<unknown>;
  onfinish: null | (() => void);
  playState?: string;
  addEventListener: (type: string, f: () => void) => void;
  /** Fires the listeners added for `type`, as the browser would. */
  emit: (type: string) => void;
};

const proto = HTMLElement.prototype as unknown as { animate?: unknown };
const g = globalThis as unknown as Record<string, unknown>;
let animate: ReturnType<typeof vi.fn>;
let anims: FakeAnim[];
let reduced: boolean;
let computed: Record<string, string>;
let hadAnimate: boolean;
let origAnimate: unknown;
let origMatchMedia: unknown;
let origGetComputedStyle: unknown;

beforeEach(() => {
  hadAnimate = "animate" in proto;
  origAnimate = proto.animate;
  origMatchMedia = g.matchMedia;
  origGetComputedStyle = g.getComputedStyle;
  anims = [];
  reduced = false;
  computed = { transform: "matrix(1, 0, 0, 1, 0, 3)" };
  animate = vi.fn(() => {
    const listeners: Array<[string, () => void]> = [];
    const a: FakeAnim = {
      cancel: vi.fn(),
      finished: Promise.resolve(),
      onfinish: null,
      addEventListener: (type, f) => void listeners.push([type, f]),
      emit: (type) => listeners.forEach(([t, f]) => t === type && f()),
    };
    anims.push(a);
    return a;
  });
  proto.animate = animate;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  g.getComputedStyle = () => computed;
});

afterEach(() => {
  if (hadAnimate) proto.animate = origAnimate;
  else delete proto.animate;
  g.matchMedia = origMatchMedia;
  g.getComputedStyle = origGetComputedStyle;
  vi.unstubAllGlobals();
});

const el = () => document.createElement("div");

describe("move", () => {
  it("animates from `from` to `to`, writes the end style at once, no fill", () => {
    const e = el();
    const a = move(e, { transform: "none" }, { from: { transform: "translateY(8px)" }, px: 8 });
    expect(a).toBe(anims[0]);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith(
      [{ transform: "translateY(8px)" }, { transform: "none" }],
      { duration: 180, easing: "cubic-bezier(0, 0, 0.2, 1)" },
    );
    expect(e.style.transform).toBe("none");
  });

  it("defaults to arrive, scales depart by 0.75, lets ms win over px", () => {
    move(el(), { opacity: "1" }, { from: { opacity: "0" } });
    expect(animate.mock.calls[0][1].easing).toBe("cubic-bezier(0, 0, 0.2, 1)");
    move(el(), { opacity: "1" }, { from: { opacity: "0" }, curve: "depart", px: 24 });
    expect(animate.mock.calls[1][1]).toEqual({ duration: 142, easing: "cubic-bezier(0.4, 0, 1, 0.6)" });
    move(el(), { opacity: "1" }, { from: { opacity: "0" }, ms: 90, px: 400 });
    expect(animate.mock.calls[2][1].duration).toBe(90);
  });

  it("retargets: cancels the running animation and starts from the computed style", () => {
    const e = el();
    move(e, { transform: "none" }, { from: { transform: "translateY(8px)" }, px: 8 });
    move(e, { transform: "translateY(16px)" }, { from: { transform: "translateY(99px)" }, px: 13 });
    expect(anims[0].cancel).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[1][0]).toEqual([
      { transform: "matrix(1, 0, 0, 1, 0, 3)" },
      { transform: "translateY(16px)" },
    ]);
  });

  it("leaves exactly one live animation after three moves in a row", () => {
    const e = el();
    for (let i = 0; i < 3; i++) move(e, { transform: `translateY(${i}px)` }, { px: 4 });
    expect(animate).toHaveBeenCalledTimes(3);
    const cancelled = anims.filter((a) => a.cancel.mock.calls.length > 0);
    expect(cancelled).toHaveLength(2);
    expect(anims[2].cancel).not.toHaveBeenCalled();
  });

  it("forgets a finished animation, so the next move uses its own `from`", () => {
    const e = el();
    move(e, { transform: "none" }, { from: { transform: "translateY(8px)" } });
    anims[0].emit("finish");
    move(e, { transform: "none" }, { from: { transform: "translateY(2px)" } });
    expect(anims[0].cancel).not.toHaveBeenCalled();
    expect(animate.mock.calls[1][0][0]).toEqual({ transform: "translateY(2px)" });
  });

  it.each(["idle", "finished"])("ignores a previous animation whose playState is %s", (state) => {
    const e = el();
    move(e, { transform: "none" }, { from: { transform: "translateY(8px)" } });
    anims[0].playState = state;
    move(e, { transform: "none" }, { from: { transform: "translateY(2px)" } });
    expect(anims[0].cancel).not.toHaveBeenCalled();
    expect(animate.mock.calls[1][0][0]).toEqual({ transform: "translateY(2px)" });
  });

  it("listens with addEventListener when available, so callers may assign onfinish", () => {
    const e = el();
    const listeners: Array<() => void> = [];
    animate.mockImplementationOnce(() => {
      const a = { cancel: vi.fn(), onfinish: null, addEventListener: (_: string, f: () => void) => listeners.push(f) };
      anims.push(a as unknown as FakeAnim);
      return a;
    });
    move(e, { transform: "none" }, { from: { transform: "translateY(8px)" } });
    anims[0].onfinish = () => {};
    listeners.forEach((f) => f());
    move(e, { transform: "none" }, { from: { transform: "translateY(2px)" } });
    expect(anims[0].cancel).not.toHaveBeenCalled();
    expect(animate.mock.calls[1][0][0]).toEqual({ transform: "translateY(2px)" });
  });

  it("under reduced motion applies the end style, does not animate, returns null; read per call", () => {
    const e = el();
    reduced = true;
    expect(move(e, { transform: "none" }, { from: { transform: "translateY(8px)" } })).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(e.style.transform).toBe("none");
    reduced = false;
    expect(move(e, { transform: "translateY(4px)" }, { from: { transform: "none" } })).not.toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("without Element.animate applies the end style and returns null", () => {
    delete proto.animate;
    const e = el();
    expect(move(e, { transform: "translateY(4px)" })).toBeNull();
    expect(e.style.transform).toBe("translateY(4px)");
  });
});

describe("tick", () => {
  let vibrate: ReturnType<typeof vi.fn>;
  const setNav = (nav: unknown) => vi.stubGlobal("navigator", nav);
  beforeEach(() => {
    vibrate = vi.fn(() => true);
    setNav({ vibrate, userActivation: { hasBeenActive: true } });
  });

  it("vibrates 10 for land and [10, 40, 10] for change", () => {
    tick("land");
    tick("change");
    expect(vibrate).toHaveBeenNthCalledWith(1, 10);
    expect(vibrate).toHaveBeenNthCalledWith(2, [10, 40, 10]);
  });

  it("is silent under reduced motion, without user activation, or without vibrate", () => {
    reduced = true;
    tick("land");
    reduced = false;
    setNav({ vibrate, userActivation: { hasBeenActive: false } });
    tick("land");
    expect(vibrate).not.toHaveBeenCalled();
    setNav({ userActivation: { hasBeenActive: true } });
    expect(() => tick("change")).not.toThrow();
  });
});
