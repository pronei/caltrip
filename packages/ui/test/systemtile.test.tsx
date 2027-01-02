import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SystemTile } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
function html(el: ReactElement) {
  const host = document.createElement("div");
  act(() => createRoot(host).render(el));
  return host;
}

it("SystemTile draws each system's vehicle on its colour, hidden from a screen reader", () => {
  for (const s of ["caltrain", "bart", "vta", "muni", "ferry", "rail", "sacrt"] as const) {
    const el = html(<SystemTile system={s} />).firstElementChild!;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.className).toContain(s);
  }
});

it("SystemTile's vehicle scales with its tile, and its size is on the element for the stylesheet", () => {
  const glyph = (size: 20 | 24 | 28 | 32) => Number(html(<SystemTile system="bart" size={size} />).querySelector("svg")!.getAttribute("width"));
  expect([glyph(20), glyph(24), glyph(28), glyph(32)]).toEqual([16, 16, 17, 20]);
  const el = html(<SystemTile system="bart" size={20} />).firstElementChild!;
  expect(el.getAttribute("data-size")).toBe("20");
});
