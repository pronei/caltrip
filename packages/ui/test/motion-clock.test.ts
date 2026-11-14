import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beat, onMinute } from "../src/lib/motion";

const g = globalThis as unknown as Record<string, unknown>;
let reduced: boolean;
let origMatchMedia: unknown;
let visibility: string;

const at = (hms: string) => new Date(`2026-11-13T${hms}Z`);
const hide = (state: string) => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at("12:00:20.000"));
  reduced = false;
  visibility = "visible";
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState);
});

afterEach(() => {
  g.matchMedia = origMatchMedia;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("onMinute", () => {
  it("fires every subscriber at each minute boundary", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onMinute(a);
    const offB = onMinute(b);
    vi.advanceTimersByTime(39_999);
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledTimes(2);
    offA();
    offB();
  });

  it("keeps one timer pending whatever the subscriber count, none after the last unsubscribe", () => {
    const offs = [onMinute(vi.fn()), onMinute(vi.fn()), onMinute(vi.fn())];
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(40_000);
    expect(vi.getTimerCount()).toBe(1);
    offs[0]();
    offs[1]();
    expect(vi.getTimerCount()).toBe(1);
    offs[2]();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("catches up once when the tab becomes visible in a later minute", () => {
    const fn = vi.fn();
    const off = onMinute(fn);
    vi.setSystemTime(at("12:07:05.000"));
    hide("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    hide("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    off();
  });

  it("ignores visibilitychange while hidden", () => {
    const fn = vi.fn();
    const off = onMinute(fn);
    vi.setSystemTime(at("12:07:05.000"));
    hide("hidden");
    expect(fn).not.toHaveBeenCalled();
    off();
  });

  it("listens for visibilitychange only while there is a subscriber", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const offA = onMinute(vi.fn());
    const offB = onMinute(vi.fn());
    expect(add.mock.calls.filter(([t]) => t === "visibilitychange")).toHaveLength(1);
    offA();
    expect(remove.mock.calls.filter(([t]) => t === "visibilitychange")).toHaveLength(0);
    offB();
    expect(remove.mock.calls.filter(([t]) => t === "visibilitychange")).toHaveLength(1);
  });

  it("a subscriber that throws does not stop the others or the re-arm", () => {
    const bad = vi.fn(() => {
      throw new Error("boom");
    });
    const good = vi.fn();
    const offBad = onMinute(bad);
    const offGood = onMinute(good);
    vi.advanceTimersByTime(40_000);
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(good).toHaveBeenCalledTimes(2);
    offBad();
    offGood();
  });

  it("is safe to unsubscribe inside a callback", () => {
    const later = vi.fn();
    let offSelf = () => {};
    const self = vi.fn(() => offSelf());
    offSelf = onMinute(self);
    const offLater = onMinute(later);
    vi.advanceTimersByTime(40_000);
    expect(self).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(self).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(2);
    offLater();
    expect(vi.getTimerCount()).toBe(0);
  });

  describe("a sole subscriber that unsubscribes itself inside its callback", () => {
    const listenerBalance = () => {
      const add = vi.spyOn(document, "addEventListener");
      const remove = vi.spyOn(document, "removeEventListener");
      return () =>
        add.mock.calls.filter(([t]) => t === "visibilitychange").length -
        remove.mock.calls.filter(([t]) => t === "visibilitychange").length;
    };

    it("leaves no timer and no listener after a timer fire, and a fresh subscribe gets exactly one timer", () => {
      const balance = listenerBalance();
      let off = () => {};
      const fn = vi.fn(() => off());
      off = onMinute(fn);
      vi.advanceTimersByTime(40_000);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(balance()).toBe(0);
      const fresh = onMinute(vi.fn());
      expect(vi.getTimerCount()).toBe(1);
      fresh();
      expect(vi.getTimerCount()).toBe(0);
    });

    it("leaves no timer and no listener after a visibilitychange catch-up, and a fresh subscribe gets exactly one timer", () => {
      const balance = listenerBalance();
      let off = () => {};
      const fn = vi.fn(() => off());
      off = onMinute(fn);
      vi.setSystemTime(at("12:07:05.000"));
      hide("visible");
      expect(fn).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(balance()).toBe(0);
      const fresh = onMinute(vi.fn());
      expect(vi.getTimerCount()).toBe(1);
      fresh();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("an unsubscribe called twice is harmless", () => {
    const keep = vi.fn();
    const offKeep = onMinute(keep);
    const off = onMinute(vi.fn());
    off();
    expect(() => off()).not.toThrow();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(40_000);
    expect(keep).toHaveBeenCalledTimes(1);
    offKeep();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("returns an unsubscribe and does not throw where document is undefined", () => {
    vi.stubGlobal("document", undefined);
    let off: () => void = () => {};
    expect(() => {
      off = onMinute(vi.fn());
    }).not.toThrow();
    expect(typeof off).toBe("function");
    expect(() => off()).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("beat", () => {
  const rootWith = (getAnimations?: unknown) => ({ getAnimations }) as unknown as Element;
  const timed = (iterations: number) => ({ getTiming: () => ({ iterations }) });
  const loop = (startTime: number) => ({ startTime, effect: timed(Infinity) });

  it("sets startTime to 0 on every looping animation under root, pseudo-elements included", () => {
    const anims = [loop(5), loop(9)];
    const getAnimations = vi.fn(() => anims);
    beat(rootWith(getAnimations));
    expect(getAnimations).toHaveBeenCalledWith({ subtree: true });
    expect(anims.map((a) => a.startTime)).toEqual([0, 0]);
  });

  it("one animation that rejects the assignment does not stop the rest", () => {
    const stubborn = {
      effect: timed(Infinity),
      set startTime(_: number) {
        throw new Error("no");
      },
    };
    const ok = loop(7);
    expect(() => beat(rootWith(() => [stubborn, ok]))).not.toThrow();
    expect(ok.startTime).toBe(0);
  });

  it("leaves a finite animation or a transition alone", () => {
    const finite = { startTime: 5, effect: timed(1) };
    const noEffect = { startTime: 6, effect: null };
    const ring = loop(9);
    beat(rootWith(() => [finite, noEffect, ring]));
    expect(finite.startTime).toBe(5);
    expect(noEffect.startTime).toBe(6);
    expect(ring.startTime).toBe(0);
  });

  it("does nothing without getAnimations", () => {
    expect(() => beat(rootWith(undefined))).not.toThrow();
  });

  it("does nothing under reduced motion", () => {
    reduced = true;
    const anims = [loop(5)];
    const getAnimations = vi.fn(() => anims);
    beat(rootWith(getAnimations));
    expect(getAnimations).not.toHaveBeenCalled();
    expect(anims[0].startTime).toBe(5);
  });
});
