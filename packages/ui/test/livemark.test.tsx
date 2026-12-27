import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayPart, LiveDot, LiveMark, SavedTrip, type LiveState } from "../src";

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
    if (!this.querySelector(".ct-signal-run")) return [];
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

const show = (state: LiveState, props = {}) => act(() => root.render(createElement(LiveMark, { state, ...props })));
/** The drawing without colour or class: what a greyscale screenshot has to go on. */
const shape = () => [...host.querySelectorAll("rect, circle")].map((e) => ["x", "y", "width", "height", "cx", "r"].map((a) => e.getAttribute(a)).join()).join("|");

describe("LiveMark", () => {
  it("live and partly run on, phase-locked with beat()", () => {
    for (const state of ["live", "partly"] as const) {
      anims = [];
      show(state);
      expect(host.querySelectorAll(".ct-signal-run").length).toBe(state === "live" ? 2 : 1);
      expect(anims.length).toBeGreaterThan(0);
      expect(anims.every((a) => a.startTime === 0)).toBe(true);
      act(() => root.render(null));
    }
  });

  it("the other states, and a still mark, never pulse", () => {
    for (const state of ["stale", "timetable", "offline", "illustrative"] as const) {
      show(state);
      expect(host.querySelector(".ct-signal-run"), state).toBeNull();
    }
    show("live", { still: true });
    expect(host.querySelector(".ct-signal-run")).toBeNull();
  });

  it("beats again when it stops being stale", () => {
    show("stale");
    expect(anims.length).toBe(0);
    show("live");
    expect(anims.length).toBeGreaterThan(0);
  });

  it("every state has a shape of its own at 8, 10, 12 and 16, on whole pixels", () => {
    for (const size of [8, 10, 12, 16]) {
      const shapes = (["live", "partly", "stale", "timetable", "offline", "illustrative"] as const).map((state) => {
        show(state, { size, still: true });
        for (const r of host.querySelectorAll("rect")) for (const a of ["x", "y", "width", "height"]) expect(Number.isInteger(Number(r.getAttribute(a)))).toBe(true);
        return shape();
      });
      expect(new Set(shapes).size, `${size}px`).toBe(6);
    }
  });

  it("is hidden from assistive tech: the words beside it carry the meaning", () => {
    show("live");
    expect(host.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("LiveDot, for one release", () => {
  it("draws the new mark with its age, and judges staleness by age (90 s) unless told", () => {
    const dot = (props: { ageSeconds: number; stale?: boolean }) => act(() => root.render(createElement(LiveDot, props)));
    dot({ ageSeconds: 5 });
    expect(host.textContent).toBe("Live · 5 s ago");
    dot({ ageSeconds: 120 });
    expect(host.textContent).toBe("Stale · 2 min");
    dot({ ageSeconds: 120, stale: false });
    expect(host.textContent).toBe("Live · 2 min ago");
  });
});

describe("the live slot of DayPart and SavedTrip", () => {
  const now = new Date(2026, 9, 22, 17, 57);
  const trip = { from: "San Francisco", to: "Palo Alto", train: 526, service: "express" as const, departs: "18:20", arrives: "18:59", stops: [{ name: "Palo Alto", time: "18:59", isYours: true }], fare: "$8.50", now };
  const live = createElement("span", { id: "live" }, "Live");

  it("sits beside the eyebrow, in a row that may hold a card (not a <p>)", () => {
    act(() => root.render(createElement(DayPart, { now, live })));
    expect(host.querySelector("#live")!.closest("p")).toBeNull();
    act(() => root.render(createElement(SavedTrip, { ...trip, live })));
    expect(host.querySelector("#live")).not.toBeNull();
  });

  it("SavedTrip: a sentence without a source stands alone", () => {
    act(() => root.render(createElement(SavedTrip, { ...trip, sourceDetail: "Delays are from 511." })));
    expect(host.querySelector("section > p:last-child")!.textContent).toBe("Delays are from 511.");
  });
});
