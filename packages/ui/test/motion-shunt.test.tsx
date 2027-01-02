import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { shuntPlan, useShunt } from "../src/lib/motion";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const g = globalThis as unknown as Record<string, unknown>;
let reduced = false, orig: unknown, root: Root;
let log: { shown: string; leaving: string; arriving: string }[];

function Host({ next }: { next: readonly string[] }) {
  const s = useShunt(next, (v) => v);
  log.push({ shown: s.shown.join(""), leaving: [...s.leaving].join(""), arriving: [...s.arriving].join("") });
  return null;
}
const show = (next: readonly string[]) => act(() => root.render(createElement(Host, { next })));
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const now = () => log.at(-1)!;

beforeEach(() => {
  vi.useFakeTimers();
  orig = g.matchMedia;
  reduced = false;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  log = [];
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  g.matchMedia = orig;
  vi.useRealTimers();
});

it("shuntPlan says who leaves, who stays in the new order, and who arrives", () => {
  expect(shuntPlan(["a", "b", "c"], ["c", "d", "a"])).toEqual({ leave: ["b"], stay: ["c", "a"], arrive: ["d"] });
});
it("useShunt holds the old value while its leavers go, then shows the new one with its arrivals", () => {
  show(["a", "b"]);
  expect(now()).toEqual({ shown: "ab", leaving: "", arriving: "" });
  show(["a", "c"]);
  expect(now()).toEqual({ shown: "ab", leaving: "b", arriving: "" });
  wait(164);
  expect(now().shown).toBe("ab");
  wait(1);
  expect(now()).toEqual({ shown: "ac", leaving: "", arriving: "c" });
  wait(220);
  expect(now()).toEqual({ shown: "ac", leaving: "", arriving: "" });
});
it("a change during the Depart replaces the pending one, and doesn't start the wait again", () => {
  show(["a", "b"]);
  show(["a"]);
  wait(60);
  show(["c"]);
  expect(now()).toEqual({ shown: "ab", leaving: "ab", arriving: "" });
  wait(105);
  expect(now()).toEqual({ shown: "c", leaving: "", arriving: "c" });
  expect(log.map((x) => x.shown)).not.toContain("a");
});
it("a change back during the Depart lets the leavers stay", () => {
  show(["a", "b"]);
  show(["a"]);
  wait(60);
  show(["a", "b"]);
  expect(now()).toEqual({ shown: "ab", leaving: "", arriving: "" });
  wait(400);
  expect(now()).toEqual({ shown: "ab", leaving: "", arriving: "" });
});
it("five changes inside one Depart end on the last, with nothing of the earlier ones", () => {
  show(["a", "b", "c", "d", "e"]);
  for (const v of ["abcd", "abc", "ab", "a"]) { show([...v]); wait(20); }
  wait(400);
  expect(now()).toEqual({ shown: "a", leaving: "", arriving: "" });
});
it("with nothing leaving it swaps at once", () => {
  show(["a"]);
  show(["a", "b"]);
  expect(now()).toEqual({ shown: "ab", leaving: "", arriving: "b" });
});
it("under reduced motion it always swaps at once, and nothing leaves or arrives", () => {
  reduced = true;
  show(["a", "b"]);
  show(["b", "c"]);
  expect(now()).toEqual({ shown: "bc", leaving: "", arriving: "" });
});
