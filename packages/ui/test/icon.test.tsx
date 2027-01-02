import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Icon, KIND_ICON, type IconName } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const hosts: HTMLElement[] = [];
function render(el: ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  hosts.push(container);
  act(() => createRoot(container).render(el));
  return container;
}
afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

describe("Icon kinds", () => {
  it.each(["commuter-train", "metro-train", "light-rail", "ferry", "layers"] as const)("draws %s", (name) => {
    const svg = render(<Icon name={name} />).querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg.children.length).toBeGreaterThan(0);
  });
  it("maps each system to its kind", () => {
    expect(KIND_ICON).toEqual({ caltrain: "commuter-train", rail: "commuter-train", bart: "metro-train", vta: "light-rail", muni: "light-rail", sacrt: "light-rail", ferry: "ferry" });
  });
  it("the four kinds are four different drawings", () => {
    const html = (n: IconName) => render(<Icon name={n} />).querySelector("svg")!.innerHTML;
    expect(new Set(["commuter-train", "metro-train", "light-rail", "ferry"].map((n) => html(n as IconName))).size).toBe(4);
  });
  it("renders at 28 for a standalone glyph", () => {
    expect(render(<Icon name="ferry" size={28} />).querySelector("svg")!.getAttribute("width")).toBe("28");
  });
});
