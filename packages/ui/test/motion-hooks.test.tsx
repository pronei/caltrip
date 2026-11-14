import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DUR, usePresence, useRoll } from "../src/lib/motion";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const proto = HTMLElement.prototype as unknown as { animate?: unknown };
const g = globalThis as unknown as Record<string, unknown>;
let animate: ReturnType<typeof vi.fn>;
let reduced: boolean;
let hadAnimate: boolean;
let origAnimate: unknown;
let origMatchMedia: unknown;
let origGetComputedStyle: unknown;
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  hadAnimate = "animate" in proto;
  origAnimate = proto.animate;
  origMatchMedia = g.matchMedia;
  origGetComputedStyle = g.getComputedStyle;
  reduced = false;
  animate = vi.fn(() => ({ cancel: vi.fn(), playState: "running", addEventListener: vi.fn() }));
  proto.animate = animate;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  g.getComputedStyle = () => ({ transform: "none" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  if (hadAnimate) proto.animate = origAnimate;
  else delete proto.animate;
  g.matchMedia = origMatchMedia;
  g.getComputedStyle = origGetComputedStyle;
  vi.useRealTimers();
});

type Presence = ReturnType<typeof usePresence>;

function setupPresence() {
  let last!: Presence;
  const Probe = ({ open }: { open: boolean }) => {
    last = usePresence(open);
    return null;
  };
  const render = (open: boolean) => act(() => root.render(createElement(Probe, { open })));
  return { render, get: () => last };
}

describe("usePresence", () => {
  it("stays present while leaving until done()", () => {
    const p = setupPresence();
    p.render(true);
    expect(p.get()).toMatchObject({ present: true, leaving: false });
    p.render(false);
    expect(p.get()).toMatchObject({ present: true, leaving: true });
    act(() => p.get().done());
    expect(p.get()).toMatchObject({ present: false, leaving: false });
  });

  it("reopening before done() cancels the leave, and a late done() is ignored", () => {
    const p = setupPresence();
    p.render(true);
    p.render(false);
    const done = p.get().done;
    p.render(true);
    expect(p.get()).toMatchObject({ present: true, leaving: false });
    act(() => done());
    expect(p.get()).toMatchObject({ present: true, leaving: false });
  });

  it("done is a stable identity", () => {
    const p = setupPresence();
    p.render(true);
    const d = p.get().done;
    p.render(false);
    expect(p.get().done).toBe(d);
  });

  it("is gone in the same commit under reduced motion", () => {
    reduced = true;
    const p = setupPresence();
    p.render(true);
    p.render(false);
    expect(p.get()).toMatchObject({ present: false, leaving: false });
  });

  it("a safety timer removes it after DUR.stop if done() never comes", () => {
    vi.useFakeTimers();
    const p = setupPresence();
    p.render(true);
    p.render(false);
    act(() => vi.advanceTimersByTime(DUR.stop - 1));
    expect(p.get().present).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(p.get().present).toBe(false);
  });

  it("clears the safety timer when done() runs or it reopens", () => {
    vi.useFakeTimers();
    const p = setupPresence();
    p.render(true);
    p.render(false);
    act(() => p.get().done());
    expect(vi.getTimerCount()).toBe(0);
    p.render(true);
    p.render(false);
    p.render(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the safety timer on unmount", () => {
    vi.useFakeTimers();
    const p = setupPresence();
    p.render(true);
    p.render(false);
    expect(vi.getTimerCount()).toBe(1);
    act(() => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(host);
  });
});

function setupRoll() {
  let textAtCall = "";
  animate.mockImplementation(function (this: HTMLElement) {
    textAtCall = this.textContent ?? "";
    return { cancel: vi.fn(), playState: "running", addEventListener: vi.fn() };
  });
  const Fig = ({ value }: { value: string | number | undefined }) => {
    const ref = useRoll<HTMLSpanElement>(value);
    return createElement("span", { ref }, value === undefined ? "" : String(value));
  };
  const render = (value: string | number | undefined) => act(() => root.render(createElement(Fig, { value })));
  return { render, text: () => textAtCall };
}

describe("useRoll", () => {
  it("does not animate on mount or for an equal value", () => {
    const r = setupRoll();
    r.render(4);
    r.render(4);
    expect(animate).not.toHaveBeenCalled();
  });

  it("slides in from below when a number rises, with the new text already in place", () => {
    const r = setupRoll();
    r.render(4);
    r.render(7);
    expect(animate).toHaveBeenCalledTimes(1);
    const frames = animate.mock.calls[0][0];
    expect(frames[0]).toEqual({ transform: "translateY(8px)" });
    expect(frames.every((f: Record<string, unknown>) => !("opacity" in f))).toBe(true);
    expect(r.text()).toBe("7");
  });

  it("slides in from above when a number falls", () => {
    const r = setupRoll();
    r.render(7);
    r.render(5);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translateY(-8px)" });
  });

  it("compares strings lexically", () => {
    const r = setupRoll();
    r.render("18:20");
    r.render("18:27");
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translateY(8px)" });
  });

  it("does not animate when a first value arrives or the value goes away", () => {
    const r = setupRoll();
    r.render(undefined);
    r.render(4);
    r.render(undefined);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not roll for a NaN that stays NaN", () => {
    const r = setupRoll();
    r.render(Number.NaN);
    r.render(Number.NaN);
    r.render(Number.NaN);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not animate between mixed types", () => {
    const r = setupRoll();
    r.render(4);
    r.render("5");
    expect(animate).not.toHaveBeenCalled();
  });
});
