import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sources, SourcesCard, SourcesLabel, type SourcesProps } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const g = globalThis as unknown as Record<string, unknown>;

let fine: boolean;
let origMatchMedia: unknown;
let host: HTMLElement;
let root: Root;

const ROWS = [
  { state: "live" as const, what: "Delays and expected times", who: "From 511", when: "8 s ago", whenSpoken: "8 seconds ago", at: "5:57:12 PM" },
  { state: "timetable" as const, ground: true, what: "Scheduled times", who: "Caltrain’s timetable, from 511.", when: "Nov 16", at: "v20261113" },
];
const render = (props: SourcesProps) => act(() => root.render(createElement("div", null,
  createElement(Sources, props, createElement(SourcesCard, { rows: ROWS })),
  createElement("button", { id: "elsewhere" }, "Elsewhere"),
)));

beforeEach(() => {
  fine = true;
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: q.includes("pointer: fine") ? fine : false });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  render({ state: "live", ageSeconds: 8 });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  g.matchMedia = origMatchMedia;
  vi.useRealTimers();
});

const button = () => host.querySelector<HTMLButtonElement>("button[aria-controls]")!;
const panel = () => document.getElementById(button().getAttribute("aria-controls")!)!;
/** A real mouse click: `detail` is the click count (Enter and Space click with 0). */
const mouseClick = () => act(() => { button().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
const key = (k: string) => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });

const words = () => button().querySelector("span[aria-hidden]:not(.ct-motion)")!.textContent;

describe("Sources", () => {
  it("is one button named by the words on it and what it opens", () => {
    expect(button().getAttribute("aria-label")).toBe("Live · 8 s ago. Where this data comes from");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    render({ state: "partly", ageSeconds: 9, late: "alerts", compact: true });
    expect(button().getAttribute("aria-label")).toBe("Alerts late. Where this data comes from");
    expect(host.querySelector("[aria-live], [role=status]")).toBeNull();
  });

  it("while it has focus its name doesn't tick, and changes only with the state", () => {
    act(() => button().focus());
    render({ state: "live", ageSeconds: 9 });
    expect(words()).toBe("Live · 9 s ago");
    expect(button().getAttribute("aria-label")).toBe("Live · 8 s ago. Where this data comes from");
    render({ state: "stale", ageSeconds: 180 });
    expect(button().getAttribute("aria-label")).toBe("Stale · 3 min. Where this data comes from");
    act(() => button().blur());
    render({ state: "stale", ageSeconds: 240 });
    expect(button().getAttribute("aria-label")).toBe("Stale · 4 min. Where this data comes from");
  });

  it("has the card's content in the page from the first render, hidden", () => {
    expect(panel().hidden).toBe(true);
    expect(panel().textContent).toContain("Delays and expected times");
    expect(renderToString(createElement(Sources, { state: "live", ageSeconds: 8 }, "Rows"))).toContain("Rows");
  });

  it("words each state, in full and compact", () => {
    const cases: [SourcesProps, string, string][] = [
      [{ state: "live", ageSeconds: 8 }, "Live · 8 s ago", "Live · 8 s"],
      [{ state: "partly", ageSeconds: 8, late: "alerts" }, "Live · 8 s ago, alerts late", "Alerts late"],
      [{ state: "stale", ageSeconds: 180 }, "Stale · 3 min", "Stale · 3 min"],
      [{ state: "timetable", ageSeconds: 8 }, "Timetable", "Timetable"],
      [{ state: "offline", ageSeconds: 720 }, "Offline · 12 min", "Offline · 12 min"],
      [{ state: "offline", ageSeconds: 720, word: "Last copy" }, "Last copy · 12 min", "Last copy · 12 min"],
      [{ state: "illustrative" }, "Illustrative", "Illustrative"],
    ];
    for (const [props, full, compact] of cases) {
      render(props);
      expect(words()).toBe(full);
      render({ ...props, compact: true });
      expect(words()).toBe(compact);
    }
  });

  it("opens on a tap, closes on another, on Escape and on a press outside", () => {
    fine = false;
    mouseClick();
    expect(panel().hidden).toBe(false);
    mouseClick();
    expect(panel().hidden).toBe(true);
    act(() => button().focus());
    mouseClick();
    key("Escape");
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
    mouseClick();
    act(() => { host.querySelector("#elsewhere")!.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(panel().hidden).toBe(true);
  });

  it("with a mouse, opens after a rest on hover or keyboard focus, and closes when they leave", () => {
    vi.useFakeTimers();
    const wrap = button().parentElement!;
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerenter")); });
    act(() => { vi.advanceTimersByTime(400); });
    expect(panel().hidden).toBe(false);
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerleave")); });
    act(() => { vi.advanceTimersByTime(250); });
    expect(panel().hidden).toBe(true);
    act(() => button().focus());
    act(() => { vi.advanceTimersByTime(400); });
    expect(panel().hidden).toBe(false);
    act(() => host.querySelector<HTMLButtonElement>("#elsewhere")!.focus());
    act(() => { vi.advanceTimersByTime(10); });
    expect(panel().hidden).toBe(true);
  });

  it("shield: a press beside an opened card lands on the shield, which only closes the card", () => {
    render({ state: "live", ageSeconds: 8, shield: true });
    const under = () => button().parentElement!.firstElementChild as HTMLElement;
    expect(under()).toBe(button());
    mouseClick();
    expect(under()).not.toBe(button());
    act(() => under().click());
    expect(panel().hidden).toBe(true);
    expect(under()).toBe(button());
  });
});

describe("SourcesCard", () => {
  it("reads each row once: what, who, how long ago, at what time", () => {
    const row = panel().querySelector("li")!.cloneNode(true) as HTMLElement;
    row.querySelectorAll("[aria-hidden=true]").forEach((e) => e.remove());
    expect(row.textContent).toBe("Delays and expected timesFrom 5118 seconds ago, at 5:57:12 PM");
  });

  it("its marks are still, and nothing in it takes focus", () => {
    expect(panel().querySelector(".ct-signal-run")).toBeNull();
    expect(panel().querySelector("a, button, input, [tabindex]")).toBeNull();
  });

  it("tags an illustrative sentence", () => {
    act(() => root.render(createElement(SourcesCard, { rows: ROWS, illustrative: true }, "A recording.")));
    expect(host.textContent).toContain("Illustrative. A recording.");
  });
});

describe("SourcesLabel", () => {
  it("is plain text: no button before there is script to answer it", () => {
    const html = renderToString(createElement(SourcesLabel));
    expect(html).toContain("Timetable");
    expect(html).not.toContain("<button");
  });
});
