// @vitest-environment jsdom
// The phone's system button when the sheet's chunk can't be had: the six links still open, in the page.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const items = [
  { system: "caltrain" as const, name: "Caltrain", href: "/?system=caltrain", note: "30 stations" },
  { system: "bart" as const, name: "BART", href: "/systems/bart/", note: "6 lines · 50 stations" },
];
let host: HTMLElement;
let unmount = () => {};
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => unmount());
  host.remove();
  vi.doUnmock("./SystemSheetOpen");
  vi.unstubAllGlobals();
});

it("without the sheet's code a press opens the links under the button, and another closes them", async () => {
  vi.doMock("./SystemSheetOpen", () => { throw new TypeError("Failed to fetch dynamically imported module"); });
  const [{ createRoot }, { default: SystemSheetIsland }] = [await import("react-dom/client"), await import("./SystemSheetIsland")];
  const root = createRoot(host);
  unmount = () => root.unmount();
  act(() => root.render(<SystemSheetIsland items={items} current="bart" region="Bay Area" />));
  const button = host.querySelector("button")!;
  expect(host.querySelector("a")).toBeNull();
  act(() => button.click());
  await vi.waitFor(() => expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/?system=caltrain", "/systems/bart/"]));
  expect(button.getAttribute("aria-expanded")).toBe("true");
  act(() => button.click());
  await vi.waitFor(() => expect(host.querySelector("a")).toBeNull());
  expect(button.getAttribute("aria-expanded")).toBe("false");
});
