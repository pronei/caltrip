import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Chip, SystemTile } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
function button(el: ReactElement) {
  const host = document.createElement("div");
  act(() => createRoot(host).render(el));
  return host.querySelector("button")!;
}
const tile = <SystemTile system="bart" size={24} />;

it("a Chip with a leading mark has no dot, and says its detail in its name", () => {
  const b = button(<Chip label="BART" count={50} detail="4 of 6 lines" leading={tile} color="#ff0000" pressed onPress={() => {}} />);
  expect(b.getAttribute("aria-pressed")).toBe("true");
  expect(b.getAttribute("aria-label")).toBe("BART, 50, 4 of 6 lines");
  expect(b.querySelector("[data-part=dot]")).toBeNull();
  expect(b.firstElementChild!.querySelector("svg")).not.toBeNull();
  expect(b.querySelector("[data-part=detail]")!.textContent).toBe("4 of 6 lines");
});
it("says a detail without a count, and a count or detail its name already says only once", () => {
  expect(button(<Chip label="BART" detail="Not in this week's data" disabled />).getAttribute("aria-label")).toBe("BART, Not in this week's data");
  expect(button(<Chip label="BART" name="BART, 50 stations, 4 of 6 lines, switches shown" count={50} detail="4 of 6 lines" />).getAttribute("aria-label")).toBe("BART, 50 stations, 4 of 6 lines, switches shown");
  expect(button(<Chip label="BART" name="BART, 150 stations" count={50} />).getAttribute("aria-label")).toBe("BART, 150 stations, 50");
});
it("a trailing glyph comes last, after the check, and is hidden", () => {
  const b = button(<Chip label="BART" pressed trailing={<i>v</i>} />);
  expect(b.lastElementChild!.getAttribute("aria-hidden")).toBe("true");
  expect(b.lastElementChild!.textContent).toBe("v");
  expect(b.lastElementChild!.previousElementSibling!.getAttribute("data-part")).toBe("check");
});
it("its visible words read apart, so its name can hold them as they are seen", () => {
  const b = button(<Chip label="BART" count={50} detail="4 of 6 lines" leading={tile} pressed trailing={<i />} />);
  expect(b.textContent!.trim()).toBe("BART 50 4 of 6 lines");
});
