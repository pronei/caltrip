import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DelayTag, DepartureRow, TimeDisplay, TrainChip } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const proto = HTMLElement.prototype as unknown as { animate?: unknown; getAnimations?: unknown };
const g = globalThis as unknown as Record<string, unknown>;
let animate: ReturnType<typeof vi.fn>;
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
  animate = vi.fn(() => ({ cancel: vi.fn(), playState: "finished", addEventListener: vi.fn() }));
  proto.animate = animate;
  proto.getAnimations = () => [];
  g.matchMedia = () => ({ matches: false });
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
  delete proto.getAnimations;
  g.matchMedia = origMatchMedia;
  g.getComputedStyle = origGetComputedStyle;
});

const render = (C: ComponentType<never>, props: object) => act(() => root.render(createElement(C as ComponentType<object>, props)));
const row = (extra: object = {}) => ({ train: 526, service: "express", departs: "18:20", ...extra });
const phase = () => host.firstElementChild!.getAttribute("data-phase");
const animated = () => animate.mock.contexts as HTMLElement[];

describe("TrainChip signal", () => {
  it("draws an aria-hidden ct-signal ring only while signalling and not departed", () => {
    render(TrainChip, { number: 526, service: "express" });
    expect(host.querySelector(".ct-signal")).toBeNull();
    render(TrainChip, { number: 526, service: "express", signal: true });
    const ring = host.querySelector(".ct-signal")!;
    expect(ring.getAttribute("aria-hidden")).toBe("true");
    render(TrainChip, { number: 526, service: "express", signal: true, departed: true });
    expect(host.querySelector(".ct-signal")).toBeNull();
  });
});

describe("DepartureRow phases", () => {
  it.each([
    [25, "calm"], [10, "soon"], [2, "soon"], [1.9, "boarding"], [undefined, "calm"],
  ])("minutesUntil %s is %s", (minutesUntil, expected) => {
    render(DepartureRow, row({ minutesUntil }));
    expect(phase()).toBe(expected);
  });

  it("boarding and departed override minutesUntil", () => {
    render(DepartureRow, row({ minutesUntil: 25, boarding: true }));
    expect(phase()).toBe("boarding");
    render(DepartureRow, row({ minutesUntil: 25, departed: true }));
    expect(phase()).toBe("departed");
  });

  it("signals the chip while boarding, and the word is unchanged", () => {
    render(DepartureRow, row({ boarding: true }));
    expect(host.querySelector(".ct-signal")).not.toBeNull();
    expect(host.textContent).toContain("Boarding");
    render(DepartureRow, row({ minutesUntil: 0.5 }));
    expect(host.querySelector(".ct-signal")).not.toBeNull();
    expect(host.textContent).toContain("Now");
  });

  it("marks the lead and the departure time for view transitions", () => {
    render(DepartureRow, row());
    expect(host.querySelector('[data-vt="chip"]')).not.toBeNull();
    expect(host.querySelector('[data-vt="time"] time')).not.toBeNull();
  });

  it("rolls only the minutes figure in soon", () => {
    render(DepartureRow, row({ minutesUntil: 6 }));
    render(DepartureRow, row({ minutesUntil: 5 }));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animated()[0].textContent).toBe("5");
    expect(host.textContent).toContain("in 5 min");
  });

  it("does not roll in calm", () => {
    render(DepartureRow, row({ minutesUntil: 25 }));
    render(DepartureRow, row({ minutesUntil: 24 }));
    expect(animate).not.toHaveBeenCalled();
    expect(host.textContent).toContain("in 24 min");
  });

  it("keeps the long countdown format", () => {
    render(DepartureRow, row({ minutesUntil: 285 }));
    expect(host.textContent).toContain("in 4 h 45 min");
  });
});

describe("DepartureRow departing", () => {
  const trailing = () => host.querySelector('[class*="trailing"]')!;
  const depart = (direction?: "nb" | "sb") => {
    render(DepartureRow, row({ minutesUntil: 1, direction }));
    render(DepartureRow, row({ departed: true, direction }));
  };

  // The slide's inputs (--ct-from-x/-y) come from DepartureRow.module.css by data-dir; jsdom applies no module CSS,
  // so the row's attribute and the rules it selects are checked separately.
  const moduleCss = readFileSync(resolve(process.cwd(), "src/components/DepartureRow/DepartureRow.module.css"), "utf8");
  const from = (selector: string) => {
    // Every rule whose selector is exactly this one, in source order.
    const body = [...moduleCss.matchAll(/(?:^|\n)([^{}\n]+?)\s*\{([^}]*)\}/g)].filter((m) => m[1].trim() === selector).map((m) => m[2]).join(";");
    return { x: /--ct-from-x:\s*([^;]+);/.exec(body)?.[1].trim(), y: /--ct-from-y:\s*([^;]+);/.exec(body)?.[1].trim() };
  };

  it("slides the Departed word in along the direction", () => {
    depart("sb");
    expect(trailing().textContent).toBe("Departed");
    expect(trailing().classList.contains("ct-arrive")).toBe(true);
    expect((trailing() as HTMLElement).dataset.dir).toBe("sb");
    expect(from('.trailing[data-dir="sb"]')).toEqual({ x: "calc(-1 * var(--ct-travel-2))", y: "0px" });
  });

  it("goes the other way northbound", () => {
    depart("nb");
    expect((trailing() as HTMLElement).dataset.dir).toBe("nb");
    expect(from('.trailing[data-dir="nb"]')).toEqual({ x: "var(--ct-travel-2)", y: "0px" });
  });

  it("rises from below without a direction", () => {
    depart();
    expect((trailing() as HTMLElement).dataset.dir).toBeUndefined();
    expect(from(".trailing")).toEqual({ x: "0px", y: "var(--ct-travel-2)" });
  });

  it("does not animate a row rendered already departed", () => {
    render(DepartureRow, row({ departed: true, direction: "sb" }));
    expect(trailing().classList.contains("ct-arrive")).toBe(false);
  });
});

describe("DelayTag", () => {
  it("rolls up when later, down when earlier, never on the first live value", () => {
    render(DelayTag, { minutes: undefined });
    render(DelayTag, { minutes: 4 });
    expect(animate).not.toHaveBeenCalled();
    render(DelayTag, { minutes: 7 });
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translateY(8px)" });
    expect(host.textContent).toContain("+7");
    expect(host.textContent).toContain("minutes late");
    render(DelayTag, { minutes: 4 });
    expect(animate.mock.calls[1][0][0]).toEqual({ transform: "translateY(-8px)" });
  });

  it("does not roll into or out of On time", () => {
    render(DelayTag, { minutes: 4 });
    render(DelayTag, { minutes: 0 });
    render(DelayTag, { minutes: 3 });
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("TimeDisplay", () => {
  it("rolls when the time changes and already shows the new value", () => {
    render(TimeDisplay, { time: "18:20" });
    render(TimeDisplay, { time: "18:27" });
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: "translateY(8px)" });
    const t = host.querySelector("time")!;
    expect(t.getAttribute("datetime")).toBe("18:27");
    expect(t.textContent).toContain("6:27");
  });
});
