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

describe("SegmentedControl, dimmed links", () => {
  it("a disabled link stays focusable, says it is dimmed, and goes nowhere", () => {
    const el = render(<SegmentedControl label="Map views" active={0} items={[{ label: "Bay", href: "/map/" }, { label: "Area", href: "/map/x/", disabled: true, describedBy: "why" }]} />);
    const a = el.querySelectorAll("a")[1];
    expect(a.getAttribute("aria-disabled")).toBe("true");
    expect(a.getAttribute("aria-describedby")).toBe("why");
    expect(a.tabIndex).toBe(0);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });
  it("a disabled link is never the current page", () => {
    const el = render(<SegmentedControl label="Map views" active={1} items={[{ label: "Bay", href: "/a" }, { label: "Area", href: "/b", disabled: true }]} />);
    expect(el.querySelectorAll("a")[1].getAttribute("aria-current")).toBeNull();
  });
});

describe("SegmentedControl, tabs out of the tab order", () => {
  const SPANS = [{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }];
  it("keeps the selected tab in the tab order", () => {
    const c = render(createElement(SegmentedControl, { label: "Span", items: SPANS, value: "30", onChange: () => {} }));
    expect([...c.querySelectorAll("button")].map((b) => b.tabIndex)).toEqual([-1, 0]);
  });
  it("pointerOnly takes every tab out of it, and a click still chooses", () => {
    let chose = "";
    const c = render(createElement(SegmentedControl, { label: "Span", items: SPANS, value: "7", onChange: (id: string) => (chose = id), pointerOnly: true }));
    const tabs = [...c.querySelectorAll("button")];
    expect(tabs.map((b) => b.tabIndex)).toEqual([-1, -1]);
    act(() => tabs[1].click());
    expect(chose).toBe("30");
  });
});
