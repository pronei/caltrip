import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Search } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
function html(el: ReactElement) {
  const host = document.createElement("div");
  act(() => createRoot(host).render(el));
  return host;
}
const status = <span id="n" role="status">298 in all</span>, near = <button type="button">Near me</button>;

it("Search shows a status and one more control inside its bar", () => {
  const f = html(<Search value="" onChange={() => {}} status={status} after={near} />).querySelector("form")!;
  expect(f.querySelector("#n")!.textContent).toBe("298 in all");
  expect([...f.querySelectorAll("button")].map((x) => x.textContent)).toContain("Near me");
});
it("with text, Clear sits between the status and the control, and the status stays the same element", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const at = (value: string) => act(() => root.render(<Search value={value} onChange={() => {}} status={status} after={near} />));
  at("");
  const before = host.querySelector("#n");
  at("san");
  expect(host.querySelector("#n")).toBe(before);
  const order = [...host.querySelectorAll("input, #n, button")].map((x) => x.getAttribute("aria-label") ?? x.id ?? x.textContent);
  expect(order.slice(1)).toEqual(["n", "Clear search", ""]);
});
