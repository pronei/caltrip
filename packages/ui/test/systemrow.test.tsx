import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SystemRow } from "../src";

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

describe("SystemRow", () => {
  it("the row's switch is labelled with the name and reports onChange(false) on click", () => {
    const onChange = vi.fn();
    const c = render(createElement(SystemRow, { system: "bart", name: "BART", on: true, onChange, note: "Trains appear when live data is connected" }));
    const sw = c.querySelector<HTMLButtonElement>("button[role=switch]")!;
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.textContent).toContain("BART");
    expect(sw.textContent).toContain("Trains appear when live data is connected");
    act(() => sw.click());
    expect(onChange).toHaveBeenCalledWith(false);
  });
  it("a disabled row can't be switched and shows its note", () => {
    const onChange = vi.fn();
    const c = render(createElement(SystemRow, { system: "rail", name: "Regional rail", on: false, onChange, disabled: true, note: "Not in this week's data" }));
    const sw = c.querySelector<HTMLButtonElement>("button[role=switch]")!;
    expect(sw.disabled).toBe(true);
    act(() => sw.click());
    expect(onChange).not.toHaveBeenCalled();
    expect(c.textContent).toContain("Not in this week's data");
  });
  it("lines render as a list of names, each beside a swatch", () => {
    const c = render(createElement(SystemRow, { system: "bart", name: "BART", on: true, onChange: () => {}, lines: [{ name: "Blue", color: "#0099cc" }, { name: "Yellow", color: "#ffff33" }] }));
    const items = [...c.querySelectorAll("ul li")];
    expect(items.map((li) => li.textContent)).toEqual(["Blue", "Yellow"]);
    expect(items.every((li) => li.querySelector("[data-swatch]"))).toBe(true);
    expect((items[1].querySelector("[data-swatch]") as HTMLElement).style.getPropertyValue("--ct-sr-line")).toBe("#ffff33");
  });
  it("the chip has aria-pressed matching on", () => {
    const onChange = vi.fn();
    const on = render(createElement(SystemRow, { system: "vta", name: "VTA", on: true, onChange, variant: "chip" })).querySelector("button")!;
    expect(on.getAttribute("aria-pressed")).toBe("true");
    act(() => on.click());
    expect(onChange).toHaveBeenCalledWith(false);
    expect(render(createElement(SystemRow, { system: "vta", name: "VTA", on: false, onChange, variant: "chip" })).querySelector("button")!.getAttribute("aria-pressed")).toBe("false");
  });
  it("the ferry swatch is dashed", () => {
    expect(render(createElement(SystemRow, { system: "ferry", name: "Ferries", on: false, onChange: () => {} })).querySelector("[data-swatch][data-dashed]")).not.toBeNull();
    expect(render(createElement(SystemRow, { system: "bart", name: "BART", on: false, onChange: () => {} })).querySelector("[data-swatch][data-dashed]")).toBeNull();
  });
});
