import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TabBar } from "../src";

const html = (el: ReactElement) => {
  const d = document.createElement("div");
  d.innerHTML = renderToString(el);
  return d;
};

describe("TabBar", () => {
  it("the alerts count is not inside the icon, so it stays when icons go", () => {
    const badge = html(<TabBar active="now" alertsCount={3} orientation="top" />).querySelector("[data-alerts-count]")!;
    expect(badge.textContent).toBe("3");
    expect(badge.closest("[data-tab-icon]")).toBeNull();
  });

  it("the active tab says so without colour", () => {
    const current = html(<TabBar active="plan" />).querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("Plan");
  });
});
