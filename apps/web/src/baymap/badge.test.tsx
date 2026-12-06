// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { curveFn, type Curve } from "@caltrip/ui";
import { Badge, glyphAt, glyphHidden } from "./Badge";

const render = (node: ReactElement) => new DOMParser().parseFromString(renderToString(node), "text/html").body;

describe("the picked train's badge", () => {
  it.each([["caltrain", "commuter-train"], ["rail", "commuter-train"], ["bart", "metro-train"], ["vta", "light-rail"], ["muni", "light-rail"], ["ferry", "ferry"]] as const)(
    "a %s train's badge carries the %s glyph", (system, kind) => {
      const el = render(<Badge system={system} reduced={false} />);
      expect(el.querySelector("[data-badge]")!.getAttribute("data-kind")).toBe(kind);
      expect(el.querySelector("svg")!.getAttribute("width")).toBe("19");
    });

  it("reduced motion marks the badge still", () => {
    expect(render(<Badge system="bart" reduced />).querySelector("[data-badge]")!.hasAttribute("data-still")).toBe(true);
  });

  it("pulses on the Signal loop with motion, and holds a still ring without it", () => {
    const moving = render(<Badge system="bart" reduced={false} />);
    expect(moving.querySelector("[data-badge]")!.hasAttribute("data-still")).toBe(false);
    expect(moving.querySelectorAll("[data-pulse].ct-signal")).toHaveLength(1);
    const still = render(<Badge system="bart" reduced />);
    expect(still.querySelectorAll("[data-pulse]")).toHaveLength(1);
    expect(still.querySelector(".ct-signal")).toBeNull();
  });

  it("is decoration: hidden from assistive tech, with nothing to focus", () => {
    const el = render(<Badge system="caltrain" service="express" reduced={false} />);
    expect(el.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelectorAll("button, a, [tabindex], [role]")).toHaveLength(0);
  });

  it("a Caltrain badge names its service, so it can start in its colour and Roll to ink", () => {
    expect(render(<Badge system="caltrain" service="limited" reduced={false} />).querySelector("[data-badge]")!.getAttribute("data-service")).toBe("limited");
    expect(render(<Badge system="bart" reduced={false} />).querySelector("[data-badge]")!.hasAttribute("data-service")).toBe(false);
  });

  it("with its line's colour, the ring takes it", () => {
    const el = render(<Badge system="bart" lineColor="#ffcc00" reduced={false} />).querySelector<HTMLElement>("[data-badge]")!;
    expect(el.style.getPropertyValue("--badge-ring")).toBe("#ffcc00");
    expect(render(<Badge system="bart" reduced={false} />).querySelector<HTMLElement>("[data-badge]")!.getAttribute("style")).toBeNull();
  });
});

describe("when the glyph shows", () => {
  it("in: the frame the disc reaches 22px of its 12 to 28, about 50 ms into the 180 ms Arrive", () => {
    const t = glyphAt("arrive", 180, (22 - 12) / (28 - 12));
    expect(t).toBeGreaterThan(45);
    expect(t).toBeLessThan(55);
  });
  it("out: the frame the disc falls under 22px, past halfway through the 135 ms Depart (slow off the mark)", () => {
    const t = glyphAt("depart", 135, (28 - 22) / (28 - 12));
    expect(t).toBeGreaterThan(80);
    expect(t).toBeLessThan(100);
  });
  it("at the ends of the move: at once, or at its end", () => {
    expect(glyphAt("arrive", 180, 0)).toBe(0);
    expect(glyphAt("arrive", 180, 1)).toBe(180);
  });
});

describe("the glyph is never drawn on a disc under 22px, wherever a move starts", () => {
  /** Every millisecond of a move: the disc's size by the curve, and whether glyphHidden hides the glyph then. */
  function sweep(from: number, to: number, curve: Curve, ms: number) {
    const ease = curveFn(curve), h = glyphHidden(from, to, curve, ms);
    return Array.from({ length: ms + 1 }, (_, t) => ({
      t,
      size: from + (to - from) * ease(t / ms),
      hidden: Boolean(h && t >= h.start && (to < from || t < h.end)),
    }));
  }
  const cases: [string, number, number, Curve, number][] = [
    ["an Arrive from the dot", 12, 28, "arrive", 180],
    ["a Depart from rest", 28, 12, "depart", 135],
    ["a Depart that cuts an Arrive short at 19px (30 ms in)", 19, 12, "depart", 135],
    ["a Depart that cuts an Arrive short at 23px", 23, 12, "depart", 135],
    ["a pick again while leaving, at 15px", 15, 28, "arrive", 180],
    ["a pick again while leaving, at 25px", 25, 28, "arrive", 180],
  ];
  it.each(cases)("%s", (_, from, to, curve, ms) => {
    for (const f of sweep(from, to, curve, ms)) {
      // Shown only at 22px or more; hidden only within a frame's growth of the crossing.
      if (!f.hidden) expect(f.size, `${f.t} ms`).toBeGreaterThanOrEqual(22);
      else expect(f.size, `${f.t} ms`).toBeLessThan(22.5);
    }
  });
  it("cut short under 22px, a Depart hides the glyph from its first frame to its end", () => {
    expect(glyphHidden(19, 12, "depart", 135)).toEqual({ start: 0, end: 135 });
  });
  it("picked again under 22px, the glyph waits for the disc; from 22px up it shows at once", () => {
    expect(glyphHidden(15, 28, "arrive", 180)!.start).toBe(0);
    expect(glyphHidden(15, 28, "arrive", 180)!.end).toBeGreaterThan(0);
    expect(glyphHidden(25, 28, "arrive", 180)).toBeNull();
  });
});
