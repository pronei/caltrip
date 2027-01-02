// The Sheet over a scrim: modal at any side, the page behind covered and inert, and a wider right panel.
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom has no AnimationEvent, so React would listen for the prefixed webkitAnimationEnd; give it the real name.
vi.hoisted(() => { (globalThis as unknown as Record<string, unknown>).AnimationEvent = class extends Event {}; });

import { Sheet, type SheetProps } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const g = globalThis as unknown as Record<string, unknown>;
let reduced: boolean;
let origMatchMedia: unknown;
let page: HTMLElement, host: HTMLElement, opener: HTMLButtonElement;
let root: Root;
const close = vi.fn();

const INSIDE = [createElement("button", { key: 1, id: "first" }, "first"), createElement("button", { key: 2, id: "last" }, "last")];
const render = (extra: Partial<SheetProps> = {}, children: ReactNode = INSIDE) =>
  act(() => root.render(createElement(Sheet, { open: true, side: "right", size: "wide", scrim: true, title: "Millbrae", onClose: close, ...extra }, children)));
const sheet = () => host.querySelector<HTMLElement>("[role=dialog]")!;
const scrim = () => host.querySelector<HTMLElement>("[data-sheet-scrim]");
const press = (key: string, shiftKey = false) => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })); });
const end = (el: Element) => act(() => { el.dispatchEvent(new Event("animationend", { bubbles: true })); });

// The page as the app has it: a header and a list beside the sheet's host, one level up from it.
beforeEach(() => {
  reduced = false;
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  close.mockClear();
  page = document.createElement("div");
  page.innerHTML = `<header><a href="#">Now</a></header><main><ul><li><button id="row">Millbrae</button></li></ul><div id="host"></div></main><nav inert></nav>`;
  document.body.append(page);
  host = page.querySelector("#host")!;
  opener = page.querySelector("#row")!;
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  g.matchMedia = origMatchMedia;
});

describe("Sheet with a scrim", () => {
  it("is a modal dialog at the right side, over a covered page", () => {
    render();
    expect(sheet().getAttribute("aria-modal")).toBe("true");
    expect(scrim()!.nextElementSibling).toBe(sheet());
    expect(scrim()!.getAttribute("aria-hidden")).toBe("true");
    act(() => scrim()!.click());
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("isn't closed by the second click of a double click that opened it", () => {
    render();
    act(() => { scrim()!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 })); });
    expect(close).not.toHaveBeenCalled();
    act(() => { scrim()!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("makes everything behind it inert, and only while it is open", () => {
    render();
    expect(page.querySelector("header")!.hasAttribute("inert")).toBe(true);
    expect(page.querySelector("ul")!.hasAttribute("inert")).toBe(true);
    for (let el: HTMLElement | null = sheet(); el; el = el.parentElement) expect(el.hasAttribute("inert")).toBe(false);
    render({ open: false });
    expect(page.querySelector("header")!.hasAttribute("inert")).toBe(false);
    expect(page.querySelector("ul")!.hasAttribute("inert")).toBe(false);
    expect(page.querySelector("nav")!.hasAttribute("inert"), "what was inert before stays so").toBe(true);
  });

  it("holds the page's scroll while it is open", () => {
    render();
    expect(document.documentElement.style.overflow).toBe("hidden");
    render({ open: false });
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("lets the page go when it is unmounted open", () => {
    render();
    act(() => root.render(null));
    expect(document.documentElement.style.overflow).toBe("");
    expect(page.querySelector("header")!.hasAttribute("inert")).toBe(false);
  });

  it("takes focus, keeps Tab inside, and gives focus back to what opened it", () => {
    render({ open: false });
    opener.focus();
    render();
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Close");
    (host.querySelector("#last") as HTMLElement).focus();
    press("Tab");
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Close");
    press("Tab", true);
    expect(document.activeElement!.id).toBe("last");
    render({ open: false });
    expect(document.activeElement).toBe(opener);
  });

  it("Escape closes it, even when what had focus inside has gone", () => {
    render();
    press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    press("Escape");
    expect(close).toHaveBeenCalledTimes(2);
    press("Tab");
    expect(sheet().contains(document.activeElement)).toBe(true);
  });

  it("leaves Escape to a card open inside it: that closes first", () => {
    render();
    // As the kit's popover does (lib/popover.ts): on the document, and it stops there.
    const card = (e: Event) => e.stopPropagation();
    document.addEventListener("keydown", card);
    press("Escape");
    document.removeEventListener("keydown", card);
    expect(close).not.toHaveBeenCalled();
    press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("leaves with its sheet", () => {
    render();
    expect(scrim()!.classList.contains("ct-arrive")).toBe(true);
    render({ open: false });
    expect(scrim()!.classList.contains("ct-depart")).toBe(true);
    end(sheet());
    expect(scrim()).toBeNull();
    expect(sheet()).toBeNull();
  });

  it("goes at once under reduced motion", () => {
    reduced = true;
    render();
    render({ open: false });
    expect(scrim()).toBeNull();
  });

  it("is not there unless asked for: the right panel is as it was", () => {
    render({ scrim: undefined, size: undefined });
    expect(scrim()).toBeNull();
    expect(sheet().hasAttribute("aria-modal")).toBe(false);
    expect(page.querySelector("header")!.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
  });
});
