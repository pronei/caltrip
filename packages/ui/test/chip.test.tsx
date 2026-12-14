import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { Chip } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const hosts: HTMLElement[] = [];
function render(el: ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  hosts.push(container);
  act(() => createRoot(container).render(el));
  return container.querySelector("button")!;
}
afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

/** What a screen reader names the chip: its aria-label, or its text. */
const nameOf = (b: HTMLElement) => b.getAttribute("aria-label") ?? b.textContent;

describe("Chip", () => {
  it("is a real button that never submits a form", () => {
    const b = render(<Chip label="Green" />);
    expect(b.tagName).toBe("BUTTON");
    expect(b.getAttribute("type")).toBe("button");
  });

  it("says aria-pressed both ways when pressed is given, and not at all when it is left out", () => {
    expect(render(<Chip label="Green" pressed />).getAttribute("aria-pressed")).toBe("true");
    expect(render(<Chip label="Green" pressed={false} />).getAttribute("aria-pressed")).toBe("false");
    expect(render(<Chip label="Green" />).hasAttribute("aria-pressed")).toBe(false);
  });

  it("a press calls onPress, and a toggle turns over", () => {
    let on = false;
    const container = document.createElement("div");
    document.body.append(container);
    hosts.push(container);
    const root = createRoot(container);
    const draw = () => act(() => root.render(<Chip label="Green" color="#339933" pressed={on} onPress={() => { on = !on; draw(); }} />));
    draw();
    const b = container.querySelector("button")!;
    act(() => b.click());
    expect(on).toBe(true);
    expect(b.getAttribute("aria-pressed")).toBe("true");
    act(() => b.click());
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });

  it("names itself by its label, by name where given, with a count appended", () => {
    expect(nameOf(render(<Chip label="Green" />))).toBe("Green");
    expect(render(<Chip label="Green" />).hasAttribute("aria-label")).toBe(false);
    expect(nameOf(render(<Chip label="Green" name="BART Green line, shown" />))).toBe("BART Green line, shown");
    expect(nameOf(render(<Chip label="Green" name="Green line" count={3} />))).toBe("Green line, 3");
    expect(nameOf(render(<Chip label="Delays" count={3} />))).toBe("Delays, 3");
    expect(nameOf(render(<Chip label="Delays" count={0} />))).toBe("Delays, 0");
  });

  it("shows the count in the mono face", () => {
    const b = render(<Chip label="Delays" count={3} />);
    expect(b.querySelector("[data-part=count]")?.textContent).toBe("3");
    const css = readFileSync(resolve(process.cwd(), "src/components/Chip/Chip.module.css"), "utf8");
    expect(css).toMatch(/\.count\s*\{[^}]*font-family:\s*var\(--ct-font-mono\)[^}]*tabular-nums/);
  });

  it("has a dot only with a colour, carrying that colour", () => {
    expect(render(<Chip label="Delays" />).querySelector("[data-part=dot]")).toBeNull();
    expect(render(<Chip label="Delays" pressed />).querySelector("[data-part=dot]")).toBeNull();
    const b = render(<Chip label="Green" color="#339933" />);
    expect(b.querySelector("[data-part=dot]")?.getAttribute("aria-hidden")).toBe("true");
    expect(b.style.getPropertyValue("--ct-chip-dot")).toBe("#339933");
  });

  it("carries a check only when pressed", () => {
    expect(render(<Chip label="Green" color="#339933" pressed />).querySelector("[data-part=check]")).not.toBeNull();
    expect(render(<Chip label="Green" color="#339933" pressed={false} />).querySelector("[data-part=check]")).toBeNull();
    expect(render(<Chip label="Green" color="#339933" />).querySelector("[data-part=check]")).toBeNull();
    const check = render(<Chip label="Green" pressed />).querySelector("[data-part=check] path");
    expect(check?.getAttribute("d")).toBe("M3 8.5l3.2 3L13 4.5");
  });

  it("disabled is not pressable", () => {
    let presses = 0;
    const b = render(<Chip label="Green" color="#339933" pressed disabled onPress={() => presses++} />);
    expect(b.disabled).toBe(true);
    act(() => b.click());
    b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(presses).toBe(0);
  });

  it("pressed and not pressed differ by shape, not colour alone", () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/Chip/Chip.module.css"), "utf8");
    expect(css).toMatch(/\.unpressed\s*\{[^}]*border-style:\s*dashed/);
    expect(css).toMatch(/\.unpressed \.dot\s*\{[^}]*background:\s*transparent/);
    expect(css).toMatch(/\.pressed[^{]*\{[^}]*border-color:\s*var\(--ct-ink\)/);
    // A pressed chip keeps the surface ground: no word on ink, and none on the line's colour.
    expect(css).not.toMatch(/\.pressed[^{]*\{[^}]*background:\s*var\(--ct-ink\)/);
  });

  it("Rolls a press in 180ms, and changes at once under reduced motion", () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/Chip/Chip.module.css"), "utf8");
    expect(css).toMatch(/\.root\s*\{[^}]*transition:[^}]*var\(--ct-dur-roll\)/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.root[^{]*\{[^}]*transition:\s*none/);
    expect(render(<Chip label="Green" />).className).toContain("ct-motion");
  });

  it("does not use the class name the map's tests reserve for SystemRow", () => {
    expect(renderToStaticMarkup(<Chip label="Green" color="#339933" count={2} pressed />)).not.toMatch(/chipName/);
  });
});
