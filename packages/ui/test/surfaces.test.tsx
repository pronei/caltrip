import { act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom has no AnimationEvent, so React would listen for the prefixed webkitAnimationEnd; give it the real name.
vi.hoisted(() => { (globalThis as unknown as Record<string, unknown>).AnimationEvent = class extends Event {}; });

vi.mock("../src/lib/motion/move", async (orig) => ({ ...(await orig<object>()), tick: vi.fn() }));

import { tick } from "../src/lib/motion/move";
import { ConnectionCard, Dialog, Sheet, StopsDisclosure, Toast, type SheetHeight } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const g = globalThis as unknown as Record<string, unknown>;
let reduced: boolean;
let origMatchMedia: unknown;
let host: HTMLElement;
let root: Root;
const render = (el: ReturnType<typeof createElement>) => act(() => root.render(el));
const end = (el: Element) => act(() => { el.dispatchEvent(new Event("animationend", { bubbles: true })); });

beforeEach(() => {
  reduced = false;
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: reduced && q.includes("reduce") });
  vi.mocked(tick).mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  g.matchMedia = origMatchMedia;
});

describe("Sheet", () => {
  const sheet = (open: boolean, extra: object = {}) => createElement(Sheet, { open, onClose: () => {}, title: "Palo Alto", ...extra }, createElement("button", null, "inside"));

  it("stays with ct-depart and inert after closing, and goes on animationend", () => {
    render(sheet(true));
    expect(host.querySelector("section")!.classList.contains("ct-arrive")).toBe(true);
    render(sheet(false));
    const el = host.querySelector("section")!;
    expect(el.classList.contains("ct-depart")).toBe(true);
    expect(el.classList.contains("ct-arrive")).toBe(false);
    expect(el.hasAttribute("inert")).toBe(true);
    end(el);
    expect(host.querySelector("section")).toBeNull();
  });

  it("ignores animationend that bubbles from a child", () => {
    render(sheet(true));
    render(sheet(false));
    end(host.querySelector("button")!);
    expect(host.querySelector("section")).not.toBeNull();
  });

  it("returns focus when open becomes false, not when the animation ends", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    render(sheet(false));
    render(sheet(true));
    expect(document.activeElement).not.toBe(opener);
    render(sheet(false));
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("a leaving sheet does not react to Escape", () => {
    const onClose = vi.fn();
    render(sheet(true, { onClose }));
    render(sheet(false, { onClose }));
    host.querySelector("section")!.focus();
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("reopening while leaving drops ct-depart and inert", () => {
    render(sheet(true));
    render(sheet(false));
    render(sheet(true));
    const el = host.querySelector("section")!;
    expect(el.classList.contains("ct-depart")).toBe(false);
    expect(el.hasAttribute("inert")).toBe(false);
  });

  it("persistent never gets ct-depart", () => {
    render(sheet(true, { persistent: true }));
    render(sheet(false, { persistent: true }));
    expect(host.querySelector(".ct-depart")).toBeNull();
    expect(host.querySelector("section")).toBeNull();
  });

  it("under reduced motion it is removed in the same commit", () => {
    reduced = true;
    render(sheet(true));
    render(sheet(false));
    expect(host.querySelector("section")).toBeNull();
  });

  it("ticks when it opens and when the handle is pressed, not on first render", () => {
    render(sheet(false, { onHeightChange: () => {} }));
    render(sheet(true, { onHeightChange: () => {} }));
    expect(tick).toHaveBeenCalledTimes(1);
    expect(tick).toHaveBeenLastCalledWith("land");
    act(() => { host.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click(); });
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it("does not tick on first render", () => {
    render(sheet(true));
    expect(tick).not.toHaveBeenCalled();
  });
});

describe("Sheet heights", () => {
  // The live map's sheet: persistent, its height held by the page.
  function Harness({ start = "peek", glance, onHeight, persistent = true, children }: { start?: SheetHeight; glance?: ReactNode; onHeight: (h: SheetHeight) => void; persistent?: boolean; children?: ReactNode }) {
    const [height, setHeight] = useState<SheetHeight>(start);
    return (
      <Sheet open persistent={persistent} onClose={() => {}} title="Trains on the Bay now" height={height} glance={glance} side="auto" position="absolute" onHeightChange={(h) => { onHeight(h); setHeight(h); }}>
        {children ?? <button type="button">inside</button>}
      </Sheet>
    );
  }
  const handle = () => host.querySelector("[data-sheet-handle]") as HTMLButtonElement;
  const rect = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

  it("a persistent sheet's handle steps peek, half, full, peek", () => {
    const seen: string[] = [];
    render(<Harness onHeight={(h) => seen.push(h)} />);
    act(() => handle().click()); act(() => handle().click()); act(() => handle().click());
    expect(seen).toEqual(["half", "full", "peek"]);
  });

  it("the handle's name says the next step", () => {
    const names: (string | null)[] = [];
    render(<Harness onHeight={() => {}} />);
    for (let i = 0; i < 3; i++) { names.push(handle().getAttribute("aria-label")); act(() => handle().click()); }
    expect(names).toEqual(["Show more of the sheet", "Show the whole sheet", "Show less of the sheet"]);
    expect(handle().getAttribute("aria-expanded")).toBe("false");
  });

  it("at peek the glance is one button that opens to half", () => {
    const seen: string[] = [];
    render(<Harness start="peek" glance={<span>11 Caltrain trains</span>} onHeight={(h) => seen.push(h)} />);
    const b = host.querySelector("[data-sheet-glance]") as HTMLButtonElement;
    expect(b.tagName).toBe("BUTTON"); expect(b.textContent).toContain("11 Caltrain trains");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    // The glance takes the handle's place; the region keeps its name from the title.
    expect(host.querySelector("[data-sheet-handle]")).toBeNull();
    expect(host.querySelector("section")!.getAttribute("aria-labelledby")).toBe(host.querySelector("h2")!.id);
    act(() => b.click()); expect(seen).toEqual(["half"]);
    expect(tick).toHaveBeenCalledWith("land");
    // Above peek the glance gives way to the handle and the header.
    expect(host.querySelector("[data-sheet-glance]")).toBeNull();
    expect(handle()).not.toBeNull();
  });

  it("a falsy glance is none: the handle and the header, not an empty button", () => {
    for (const glance of [false, "", null, 0]) {
      render(<Harness start="peek" glance={glance} onHeight={() => {}} />);
      expect(host.querySelector("[data-sheet-glance]"), `glance=${JSON.stringify(glance)}`).toBeNull();
      expect(handle().getAttribute("aria-label")).toBe("Show more of the sheet");
      expect(host.querySelector("section")!.className).not.toMatch(/glancing/);
      act(() => root.unmount());
      root = createRoot(host);
    }
  });

  it("a sheet that isn't persistent still only offers peek and half", () => {
    const seen: string[] = [];
    render(<Harness persistent={false} glance={<span>11 Caltrain trains</span>} onHeight={(h) => seen.push(h)} />);
    // No glance button: the handle and the title are there at peek, as before.
    expect(host.querySelector("[data-sheet-glance]")).toBeNull();
    expect(handle().getAttribute("aria-label")).toBe("Show more of the sheet");
    act(() => handle().click());
    expect(handle().getAttribute("aria-label")).toBe("Show less of the sheet");
    expect(handle().getAttribute("aria-expanded")).toBe("true");
    act(() => handle().click()); act(() => handle().click());
    expect(seen).toEqual(["half", "peek", "half"]);
    expect(host.querySelector("section")!.getAttribute("role")).toBe("dialog");
    expect(host.querySelector("section")!.hasAttribute("aria-modal")).toBe(false);
  });

  // jsdom has no layout or :focus-visible, so the geometry and the focus's origin are stubbed; browser tests in
  // apps/web/e2e/map-pane.spec.ts cover the real thing.
  /** A half sheet whose body shows 364px of its content from screen y 480 to 844, holding `above` and `below`. */
  function halfSheet(onHeight: (h: SheetHeight) => void, persistent = true) {
    render(
      <Harness start="half" persistent={persistent} onHeight={onHeight}>
        <button type="button">above</button>
        <button type="button">below</button>
      </Harness>
    );
    const [above, below] = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((b) => ["above", "below"].includes(b.textContent!));
    const body = above.parentElement!;
    body.getBoundingClientRect = rect(480, 844);
    Object.defineProperty(body, "clientHeight", { configurable: true, value: 364 });
    const scroll = (top: number) => Object.defineProperty(body, "scrollTop", { configurable: true, value: top });
    scroll(0);
    return { above, below, scroll };
  }
  /** How focus arrived: `:focus-visible` matches for the keyboard, not for a click; "none" is an engine without the selector. */
  const from = (el: Element, how: "keyboard" | "pointer" | "none") => {
    el.matches = (q: string) => {
      if (q !== ":focus-visible") return Element.prototype.matches.call(el, q);
      if (how === "none") throw new SyntaxError("unknown pseudo-class");
      return how === "keyboard";
    };
  };

  it("a sheet that isn't persistent stays at half when focus moves below the fold", () => {
    const seen: string[] = [];
    const { below } = halfSheet((h) => seen.push(h), false);
    below.getBoundingClientRect = rect(900, 944);
    from(below, "keyboard");
    act(() => below.focus());
    expect(seen).toEqual([]);
  });

  it("at half, the keyboard reaching content below the fold takes the sheet to full", () => {
    const seen: string[] = [];
    const { above, below, scroll } = halfSheet((h) => seen.push(h));
    from(above, "keyboard"); from(below, "keyboard");
    above.getBoundingClientRect = rect(490, 534);
    act(() => above.focus());
    expect(seen).toEqual([]);
    // As a browser does, the body has already scrolled `below` into view when the focus event arrives: on screen it is
    // inside the body (804 < 844), but its bottom in the content (804 - 480 + 100 = 424) is past the fold (364).
    scroll(100);
    below.getBoundingClientRect = rect(760, 804);
    act(() => below.focus());
    expect(seen).toEqual(["full"]);
    // At full it stays: nothing further is asked for.
    above.focus(); act(() => below.focus());
    expect(seen).toEqual(["full"]);
  });

  // The body's height is a whole number of pixels and a box's bottom often isn't (a 20.8px line): up to a pixel past the
  // fold is a sliver nobody could see. map-pane.spec.ts builds the same in a browser (0, 0.4 and 3px past the fold).
  it("at half, an element ending flush with the fold or under a pixel past it leaves it at half; more opens it", () => {
    for (const [bottom, opens] of [[844, false], [844.4, false], [845, false], [845.5, true], [847, true]] as const) {
      const seen: string[] = [];
      const { above, below } = halfSheet((h) => seen.push(h));
      from(below, "keyboard");
      below.getBoundingClientRect = rect(bottom - 44, bottom);
      act(() => below.focus());
      expect(seen, `bottom ${bottom}, ${bottom - 480}px into a 364px fold`).toEqual(opens ? ["full"] : []);
      above.focus();
      act(() => root.unmount());
      root = createRoot(host);
    }
  });

  it("at half, a click on something the rider scrolled to below the fold leaves it at half", () => {
    const seen: string[] = [];
    const { below, scroll } = halfSheet((h) => seen.push(h));
    scroll(100);
    below.getBoundingClientRect = rect(760, 804);
    from(below, "pointer");
    act(() => below.focus());
    expect(seen).toEqual([]);
  });

  it("where :focus-visible isn't known, focus below the fold counts as the keyboard's", () => {
    const seen: string[] = [];
    const { below } = halfSheet((h) => seen.push(h));
    below.getBoundingClientRect = rect(860, 904);
    from(below, "none");
    act(() => below.focus());
    expect(seen).toEqual(["full"]);
  });
});

describe("Sheet at peek, with a keyboard", () => {
  // The live map's sheet at peek on a phone: its body has no height under the glance, so nothing Tab reaches in it shows.
  function Peek({ onHeight, glance = <span>11 Caltrain trains</span>, persistent = true }: { onHeight: (h: SheetHeight) => void; glance?: ReactNode; persistent?: boolean }) {
    const [height, setHeight] = useState<SheetHeight>("peek");
    return (
      <Sheet open persistent={persistent} onClose={() => {}} title="Trains on the Bay now" height={height} glance={glance} side="auto" position="absolute" onHeightChange={(h) => { onHeight(h); setHeight(h); }}>
        <a href="#a">a link in the body</a>
      </Sheet>
    );
  }
  const link = () => host.querySelector<HTMLAnchorElement>('a[href="#a"]')!;
  const keyboard = (el: Element, yes: boolean) => { el.matches = (q: string) => (q === ":focus-visible" ? yes : Element.prototype.matches.call(el, q)); };

  it("keyboard focus entering the body opens the sheet to half, once", () => {
    const seen: string[] = [];
    render(<Peek onHeight={(h) => seen.push(h)} />);
    keyboard(link(), true);
    act(() => link().focus());
    expect(seen).toEqual(["half"]);
    expect(host.querySelector("[data-sheet-glance]")).toBeNull();
    // At half the link is above the fold (jsdom's boxes are all zero): nothing more is asked for.
    link().blur(); act(() => link().focus());
    expect(seen).toEqual(["half"]);
  });

  it("the body itself, focused from the keyboard (it scrolls, so it is in the tab order), opens it too", () => {
    const seen: string[] = [];
    render(<Peek onHeight={(h) => seen.push(h)} />);
    const body = link().parentElement!;
    body.tabIndex = 0;
    keyboard(body, true);
    act(() => body.focus());
    expect(seen).toEqual(["half"]);
  });

  it("without a glance the handle stands at peek, and the rule is the same", () => {
    const seen: string[] = [];
    render(<Peek glance={null} onHeight={(h) => seen.push(h)} />);
    expect(host.querySelector("[data-sheet-handle]")).not.toBeNull();
    keyboard(link(), true);
    act(() => link().focus());
    expect(seen).toEqual(["half"]);
  });

  it("a click or tap leaves it at peek", () => {
    const seen: string[] = [];
    render(<Peek onHeight={(h) => seen.push(h)} />);
    keyboard(link(), false);
    act(() => link().focus());
    expect(seen).toEqual([]);
  });

  it("where `auto` is the side pane (the glance is hidden) it stays as it is", () => {
    const seen: string[] = [];
    render(<Peek onHeight={(h) => seen.push(h)} />);
    host.querySelector<HTMLElement>("[data-sheet-glance]")!.style.display = "none";
    keyboard(link(), true);
    act(() => link().focus());
    expect(seen).toEqual([]);
  });

  it("a sheet that isn't persistent stays at peek", () => {
    const seen: string[] = [];
    render(<Peek persistent={false} onHeight={(h) => seen.push(h)} />);
    keyboard(link(), true);
    act(() => link().focus());
    expect(seen).toEqual([]);
  });
});

describe("Toast", () => {
  const toast = (t: { message: string } | null) => createElement(Toast, { toast: t, onDismiss: () => {} });

  it("keeps the last message with ct-depart until animationend", () => {
    render(toast({ message: "Reminder set" }));
    render(toast(null));
    const el = host.querySelector(".ct-depart")!;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain("Reminder set");
    expect(host.querySelector("[role=status]")).not.toBeNull();
    end(el);
    expect(host.querySelector(".ct-depart")).toBeNull();
    expect(host.textContent).not.toContain("Reminder set");
    expect(host.querySelector("[role=status]")).not.toBeNull();
  });

  it("a leaving toast is inert (not the status region), and reopened it is not", () => {
    const t = { message: "Undo me", action: { label: "Undo", onClick: () => {} } };
    render(toast(t));
    expect(host.querySelector(".ct-arrive")!.hasAttribute("inert")).toBe(false);
    render(toast(null));
    const el = host.querySelector(".ct-depart")!;
    expect(el.hasAttribute("inert")).toBe(true);
    expect(host.querySelector("[role=status]")!.hasAttribute("inert")).toBe(false);
    render(toast(t));
    expect(host.querySelector(".toast, [class*=toast]")!.hasAttribute("inert")).toBe(false);
  });

  it("a new toast arriving while leaving replaces it at once", () => {
    render(toast({ message: "One" }));
    render(toast(null));
    render(toast({ message: "Two" }));
    expect(host.querySelector(".ct-depart")).toBeNull();
    expect(host.textContent).toContain("Two");
    expect(host.textContent).not.toContain("One");
  });
});

describe("Dialog", () => {
  let showModal: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let origShow: unknown, origClose: unknown;
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  beforeEach(() => {
    origShow = proto.showModal;
    origClose = proto.close;
    // jsdom's <dialog> support is partial: stub both so open state and the close event are exercised.
    showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); });
    proto.showModal = showModal;
    proto.close = close;
  });
  afterEach(() => { proto.showModal = origShow; proto.close = origClose; });

  const dialog = (open: boolean, onClose = () => {}) => createElement(Dialog, { open, title: "Cancel trip?", onClose });

  it("adds ct-depart and closes only after animationend", () => {
    const onClose = vi.fn();
    render(dialog(true, onClose));
    expect(showModal).toHaveBeenCalledTimes(1);
    render(dialog(false, onClose));
    const d = host.querySelector("dialog")!;
    expect(d.classList.contains("ct-depart")).toBe(true);
    expect(d.classList.contains("ct-arrive")).toBe(false);
    expect(close).not.toHaveBeenCalled();
    end(d);
    expect(close).toHaveBeenCalledTimes(1);
    expect(d.classList.contains("ct-depart")).toBe(false);
  });

  it("is inert while leaving and not once reopened", () => {
    render(dialog(true));
    const d = host.querySelector("dialog")!;
    expect(d.hasAttribute("inert")).toBe(false);
    render(dialog(false));
    expect(d.hasAttribute("inert")).toBe(true);
    render(dialog(true));
    expect(d.hasAttribute("inert")).toBe(false);
    expect(d.classList.contains("ct-depart")).toBe(false);
  });

  it("Escape (the native close) calls onClose once", () => {
    const onClose = vi.fn();
    render(dialog(true, onClose));
    const d = host.querySelector("dialog")!;
    act(() => { d.removeAttribute("open"); d.dispatchEvent(new Event("close")); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("under reduced motion it closes at once", () => {
    reduced = true;
    render(dialog(true));
    render(dialog(false));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("disclosures", () => {
  it("ConnectionCard's panel stays with ct-depart until animationend", () => {
    const card = (open: boolean) => createElement(ConnectionCard, { agency: "VTA", name: "Light Rail", summary: "Every 15 min", open, onToggle: () => {} });
    render(card(true));
    const panel = host.querySelector<HTMLElement>("[id]:not(button)")!;
    expect(panel.hidden).toBe(false);
    render(card(false));
    expect(panel.hidden).toBe(false);
    expect(panel.classList.contains("ct-depart")).toBe(true);
    end(panel);
    expect(panel.hidden).toBe(true);
    expect(panel.classList.contains("ct-depart")).toBe(false);
  });

  it("ConnectionCard's panel is inert while leaving and not once reopened", () => {
    const card = (open: boolean) => createElement(ConnectionCard, { agency: "VTA", name: "Light Rail", summary: "Every 15 min", open, onToggle: () => {} });
    render(card(true));
    const panel = host.querySelector<HTMLElement>("[id]:not(button)")!;
    render(card(false));
    expect(panel.hasAttribute("inert")).toBe(true);
    render(card(true));
    expect(panel.hasAttribute("inert")).toBe(false);
  });

  it("StopsDisclosure's list is inert while leaving and not once reopened", () => {
    render(createElement(StopsDisclosure, { durationMinutes: 39, stops: [{ name: "Palo Alto", time: "18:59", isYours: true }], defaultOpen: true }));
    const list = host.querySelector("ol")!;
    const toggle = host.querySelector<HTMLButtonElement>("button")!;
    act(() => { toggle.click(); });
    expect(list.hasAttribute("inert")).toBe(true);
    act(() => { toggle.click(); });
    expect(list.hasAttribute("inert")).toBe(false);
  });

  it("StopsDisclosure says what the train skips, in the toggle and in the list-only form", () => {
    const stops = [{ name: "Millbrae", time: "18:38" }, { name: "Palo Alto", time: "18:59", isYours: true }];
    render(createElement(StopsDisclosure, { durationMinutes: 39, stops, skipped: 9 }));
    expect(host.querySelector("button")!.textContent).toBe("39 min · 1 stop · skips 9");
    render(createElement(StopsDisclosure, { stops, skipped: 9 }));
    expect(host.querySelector("button")!.textContent).toBe("1 stop · skips 9");
    render(createElement(StopsDisclosure, { durationMinutes: 39, stops }));
    expect(host.querySelector("button")!.textContent).toBe("39 min · 1 stop");
  });

  it("StopsDisclosure's list-only form has no toggle, shows its list at once, and the count names the list", () => {
    render(createElement(StopsDisclosure, { listOnly: true, skipped: 9, stops: [{ name: "Millbrae", time: "18:38" }, { name: "Palo Alto", time: "18:59", isYours: true }] }));
    expect(host.querySelector("button")).toBeNull();
    const list = host.querySelector("ol")!;
    expect(list.hidden).toBe(false);
    expect(list.classList.contains("ct-fade")).toBe(false);
    expect(host.querySelector("p")!.textContent).toBe("1 stop · skips 9");
    expect(list.getAttribute("aria-labelledby")).toBe(host.querySelector("p")!.id);
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect(host.textContent).toContain("your stop");
  });

  it("StopsDisclosure's list stays with ct-depart until animationend", () => {
    render(createElement(StopsDisclosure, { durationMinutes: 39, stops: [{ name: "Palo Alto", time: "18:59", isYours: true }], defaultOpen: true }));
    const list = host.querySelector("ol")!;
    act(() => { host.querySelector<HTMLButtonElement>("button")!.click(); });
    expect(list.hidden).toBe(false);
    expect(list.classList.contains("ct-depart")).toBe(true);
    end(list);
    expect(list.hidden).toBe(true);
  });
});
