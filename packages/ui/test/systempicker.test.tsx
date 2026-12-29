import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SystemPicker, SystemTile, type SystemPickerItem } from "../src";

function html(el: ReactElement) {
  const host = document.createElement("div");
  host.innerHTML = renderToString(el);
  return host;
}
const items: SystemPickerItem[] = [
  { system: "caltrain", name: "Caltrain", href: "/", note: "30 stations" },
  { system: "bart", name: "BART", href: "/systems/bart/", note: "6 lines · 50 stations" },
];

describe("SystemPicker", () => {
  it("is a named nav of links, in the order given, with the current one marked", () => {
    const nav = html(<SystemPicker items={items} current="bart" />).querySelector("nav")!;
    expect(nav.getAttribute("aria-label")).toBe("Transit system");
    expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/", "/systems/bart/"]);
    expect([...nav.querySelectorAll('[aria-current="page"]')].map((a) => a.textContent)).toEqual([expect.stringContaining("BART")]);
    expect(nav.querySelector("button")).toBeNull();
  });
  it("chips are the name alone; rows add the note, and Showing on the current one", () => {
    expect(html(<SystemPicker items={items} current="bart" />).textContent).not.toContain("50 stations");
    const rows = html(<SystemPicker items={items} current="bart" variant="rows" />);
    expect(rows.textContent).toContain("6 lines · 50 stations");
    expect(rows.querySelector('[aria-current="page"]')!.textContent).toContain("Showing");
    expect(rows.querySelector("a:not([aria-current])")!.textContent).not.toContain("Showing");
  });
  it("draws each system's vehicle, hidden from a screen reader", () => {
    expect(html(<SystemPicker items={items} current="bart" />).querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
  });
  it("marks the current chip with a glyph the others don't have, not by colour alone", () => {
    const nav = html(<SystemPicker items={items} current="bart" />);
    expect(nav.querySelectorAll('[aria-current="page"] svg').length).toBe(2);
    expect(nav.querySelectorAll("a:not([aria-current]) svg").length).toBe(1);
  });
});

it("SystemTile is a system's vehicle on its own, hidden from a screen reader", () => {
  const tile = html(<SystemTile system="ferry" />).firstElementChild!;
  expect(tile.getAttribute("aria-hidden")).toBe("true");
  expect(tile.querySelectorAll("svg").length).toBe(1);
});
