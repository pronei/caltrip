import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayPart, LiveDot, SavedTrip } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const proto = Element.prototype as unknown as { getAnimations?: unknown };
const g = globalThis as unknown as Record<string, unknown>;
let hadGet: boolean;
let origGet: unknown;
let origMatchMedia: unknown;
let anims: { startTime: number | null }[];
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  hadGet = "getAnimations" in proto;
  origGet = proto.getAnimations;
  origMatchMedia = g.matchMedia;
  anims = [];
  proto.getAnimations = vi.fn(function (this: Element) {
    if (!this.querySelector(".ct-signal")) return [];
    const a = { startTime: null as number | null, effect: { getTiming: () => ({ iterations: Infinity }) } };
    anims.push(a);
    return [a];
  });
  g.matchMedia = () => ({ matches: false });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  if (hadGet) proto.getAnimations = origGet;
  else delete proto.getAnimations;
  g.matchMedia = origMatchMedia;
});

describe("LiveDot", () => {
  it("a fresh dot has a ct-signal child and phase-locks it with beat()", () => {
    act(() => root.render(createElement(LiveDot, { ageSeconds: 5 })));
    expect(host.querySelector(".ct-signal")).not.toBeNull();
    expect(anims.length).toBeGreaterThan(0);
    expect(anims.every((a) => a.startTime === 0)).toBe(true);
  });

  it("a stale dot renders no ct-signal child", () => {
    act(() => root.render(createElement(LiveDot, { ageSeconds: 200 })));
    expect(host.querySelector(".ct-signal")).toBeNull();
  });

  it("beats again when it stops being stale", () => {
    act(() => root.render(createElement(LiveDot, { ageSeconds: 200 })));
    expect(anims.length).toBe(0);
    act(() => root.render(createElement(LiveDot, { ageSeconds: 5 })));
    expect(anims.length).toBeGreaterThan(0);
    expect(anims.every((a) => a.startTime === 0)).toBe(true);
  });
});

describe("stale through DayPart and SavedTrip", () => {
  const now = new Date(2026, 9, 22, 17, 57);
  const trip = { from: "San Francisco", to: "Palo Alto", train: 526, service: "express" as const, departs: "18:20", arrives: "18:59", stops: [{ name: "Palo Alto", time: "18:59", isYours: true }], fare: "$8.50", now };

  it("DayPart: 120 s with stale={false} reads Live; with stale it reads Stale", () => {
    act(() => root.render(createElement(DayPart, { now, ageSeconds: 120, stale: false })));
    expect(host.textContent).toContain("Live · 2 min ago");
    expect(host.textContent).not.toContain("Stale");
    act(() => root.render(createElement(DayPart, { now, ageSeconds: 120, stale: true })));
    expect(host.textContent).toContain("Stale · 2 min");
  });

  it("DayPart: without stale the dot still judges by age (90 s)", () => {
    act(() => root.render(createElement(DayPart, { now, ageSeconds: 120 })));
    expect(host.textContent).toContain("Stale");
  });

  it("SavedTrip: passes stale through to the dot", () => {
    act(() => root.render(createElement(SavedTrip, { ...trip, ageSeconds: 120, stale: false })));
    expect(host.textContent).toContain("Live · 2 min ago");
    expect(host.textContent).not.toContain("Stale");
    act(() => root.render(createElement(SavedTrip, { ...trip, ageSeconds: 120, stale: true })));
    expect(host.textContent).toContain("Stale · 2 min");
  });
});
