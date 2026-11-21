import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InfoTip } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const g = globalThis as unknown as Record<string, unknown>;

let fine: boolean;
let origMatchMedia: unknown;
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  fine = true;
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: q.includes("pointer: fine") ? fine : false });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(createElement("div", null,
    createElement(InfoTip, { label: "What the marks mean", title: "Reading the line" }, createElement("p", null, "Hollow marks are from the timetable."), createElement("a", { href: "/map" }, "Live map")),
    createElement("button", { id: "elsewhere" }, "Elsewhere"),
  )));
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

describe("InfoTip", () => {
  it("is a labelled button that controls a hidden panel, closed on the server and on first render", () => {
    const html = renderToString(createElement(InfoTip, { label: "What the marks mean" }, "Words"));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("hidden");
    expect(button().getAttribute("aria-label")).toBe("What the marks mean");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(panel().hidden).toBe(true);
    expect(panel().textContent).toContain("Hollow marks are from the timetable.");
  });

  it("toggles on click (or Enter, which clicks a button)", () => {
    act(() => button().click());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(panel().hidden).toBe(false);
    act(() => button().click());
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape and puts focus back on the button when it was in the panel", () => {
    act(() => button().click());
    const link = panel().querySelector("a")!;
    act(() => link.focus());
    key("Escape");
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside without taking focus from where it went", () => {
    act(() => button().click());
    const other = host.querySelector<HTMLButtonElement>("#elsewhere")!;
    act(() => { other.focus(); other.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(other);
  });

  it("with a fine pointer, opens after a delay on hover and closes when the pointer leaves", () => {
    vi.useFakeTimers();
    const wrap = button().parentElement!;
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerenter")); });
    expect(panel().hidden).toBe(true);
    act(() => { vi.advanceTimersByTime(400); });
    expect(panel().hidden).toBe(false);
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerleave")); });
    act(() => { vi.advanceTimersByTime(250); });
    expect(panel().hidden).toBe(true);
  });

  it("a click while hover has it open pins it, so leaving doesn't close it", () => {
    vi.useFakeTimers();
    const wrap = button().parentElement!;
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerenter")); });
    act(() => { vi.advanceTimersByTime(400); });
    mouseClick();
    expect(button().getAttribute("aria-expanded")).toBe("true");
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerleave")); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(panel().hidden).toBe(false);
  });

  it("closes a hover-opened panel on Escape while focus is elsewhere (WCAG 1.4.13)", () => {
    vi.useFakeTimers();
    const wrap = button().parentElement!;
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerenter")); });
    act(() => { vi.advanceTimersByTime(400); });
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(document.body);
    key("Escape");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(panel().hidden).toBe(true);
  });

  it("after keyboard focus opens it, the first Enter closes it and the next opens it again", () => {
    vi.useFakeTimers();
    act(() => button().focus());
    act(() => { vi.advanceTimersByTime(400); });
    expect(button().getAttribute("aria-expanded")).toBe("true");
    act(() => button().click()); // Enter on a button: a click with detail 0
    expect(button().getAttribute("aria-expanded")).toBe("false");
    act(() => button().click());
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });

  it("never opens on hover or focus without a fine pointer (phones)", () => {
    fine = false;
    vi.useFakeTimers();
    const wrap = button().parentElement!;
    act(() => { wrap.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); wrap.dispatchEvent(new PointerEvent("pointerenter")); });
    act(() => button().focus());
    act(() => { vi.advanceTimersByTime(1000); });
    expect(panel().hidden).toBe(true);
  });

  it("opens on keyboard focus after the delay with a fine pointer, and closes when focus leaves", () => {
    vi.useFakeTimers();
    act(() => button().focus());
    act(() => { vi.advanceTimersByTime(400); });
    expect(panel().hidden).toBe(false);
    act(() => host.querySelector<HTMLButtonElement>("#elsewhere")!.focus());
    act(() => { vi.advanceTimersByTime(10); });
    expect(panel().hidden).toBe(true);
  });
});
