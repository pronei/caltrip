import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SegmentedControl } from "../src";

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

const SHORTCUTS = [
  { label: "Bay", href: "#bay" },
  { label: "Area", href: "#area" },
  { label: "Station", href: "#station" },
];

describe("SegmentedControl, links", () => {
  it("marks the active link as the current page and raises the thumb under it", () => {
    const c = render(createElement(SegmentedControl, { label: "Map view", items: SHORTCUTS, active: 1 }));
    const links = [...c.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
    const nav = c.querySelector("nav")!;
    expect(nav.style.getPropertyValue("--ct-seg-i")).toBe("1");
    expect(c.querySelector("[aria-hidden=true]")).not.toBeNull();
  });
  it("with active -1 shows no selection: no current link and no thumb (#186)", () => {
    const c = render(createElement(SegmentedControl, { label: "Map view", items: SHORTCUTS, active: -1 }));
    expect([...c.querySelectorAll("a")].map((a) => a.getAttribute("aria-current"))).toEqual([null, null, null]);
    expect(c.querySelector("[aria-hidden=true]")).toBeNull();
    expect(c.querySelector("nav")!.style.getPropertyValue("--ct-seg-i")).toBe("");
    // Every link is still a link a rider can take.
    expect([...c.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#bay", "#area", "#station"]);
  });
  it("treats an index outside the items as no selection too", () => {
    const c = render(createElement(SegmentedControl, { label: "Map view", items: SHORTCUTS, active: 3 }));
    expect(c.querySelector("[aria-current]")).toBeNull();
    expect(c.querySelector("[aria-hidden=true]")).toBeNull();
  });
});
