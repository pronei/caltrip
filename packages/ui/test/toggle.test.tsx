import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Toggle } from "../src";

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

describe("Toggle", () => {
  it("hideLabel keeps the name and shows no label text", () => {
    const el = render(<Toggle label="BART on the map" hideLabel checked onChange={() => {}} />);
    const sw = el.querySelector('[role="switch"]')!;
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.getAttribute("aria-label") ?? sw.textContent).toContain("BART on the map");
    expect(el.querySelector(".ct-sr")?.textContent).toBe("BART on the map");
  });
  it("without hideLabel nothing changes", () => {
    const el = render(<Toggle label="Traffic" checked={false} onChange={() => {}} />);
    expect(el.querySelector(".ct-sr")).toBeNull();
  });
});
