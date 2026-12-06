// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { Badge, glyphAt } from "./Badge";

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
