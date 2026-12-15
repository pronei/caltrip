import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Chip, SystemCard, useSystemCards, type SystemKey } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const hosts: { el: HTMLElement; root: Root }[] = [];
function render(el: ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  hosts.push({ el: container, root });
  act(() => root.render(el));
  return container;
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  for (const h of hosts.splice(0)) {
    act(() => h.root.unmount());
    h.el.remove();
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const chipsOf = (name: string, lines: string[]) => (
  <div role="group" aria-label={`${name} lines on the map`}>
    {lines.map((l, i) => <Chip key={l} label={l} color="#339933" pressed={i === 0} onPress={() => {}} />)}
  </div>
);
/** Caltrain has one line, so no chips; BART and VTA have theirs. */
const SYSTEMS: { id: SystemKey; name: string; note: string; lines?: string[] }[] = [
  { id: "caltrain", name: "Caltrain", note: "11 trains · positions from 511" },
  { id: "bart", name: "BART", note: "6 lines · 38 trains · estimated from BART’s stop times", lines: ["Yellow", "Orange"] },
  { id: "vta", name: "VTA light rail", note: "3 lines · 21 trains · positions from 511", lines: ["Orange", "Green", "Blue"] },
];

/** Three cards from one useSystemCards(): Caltrain, BART, VTA light rail (less any in `without`). */
function Cards({ onSwitch, missing, without = [] }: { onSwitch?: (on: boolean) => void; missing?: number; without?: SystemKey[] }) {
  const cards = useSystemCards<SystemKey>();
  return (
    <div>
      {SYSTEMS.filter((sys) => !without.includes(sys.id)).map((sys, i) => (
        <SystemCard
          key={sys.id}
          system={sys.id}
          name={sys.name}
          note={i === missing ? "Not in this week’s data" : sys.note}
          on={i !== missing}
          onSwitch={(on) => onSwitch?.(on)}
          missing={i === missing}
          state={cards.stateOf(sys.id)}
          onToggle={() => cards.toggle(sys.id)}
          // A system missing from this week's data has no lines, so no chips.
          chips={sys.lines && i !== missing ? chipsOf(sys.name, sys.lines) : undefined}
        />
      ))}
    </div>
  );
}

const heads = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>("[data-system-card] button[aria-controls]")];
const card = (el: HTMLElement, i: number) => el.querySelectorAll<HTMLElement>("[data-system-card]")[i];
const states = (el: HTMLElement) => [0, 1, 2].map((i) => card(el, i).dataset.state);
const point = (el: Element, type: "pointerenter" | "pointerover" | "mouseenter" | "mouseover") =>
  act(() => {
    el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { pointerType: "mouse", bubbles: type === "pointerover" }) : new MouseEvent(type, { bubbles: type === "mouseover" }));
  });

// The owner's review, 2026-12-15: no card opens on hover, and an opened card holds only its lines' chips; the marks'
// key is the page's, outside the cards.
describe("useSystemCards and SystemCard", () => {
  it("resting a pointer on a head, however long, opens nothing and adds no timer", () => {
    const el = render(<Cards />);
    for (const h of [...heads(el), card(el, 0)]) for (const type of ["pointerenter", "pointerover", "mouseenter", "mouseover"] as const) point(h, type);
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(5_000));
    expect(states(el)).toEqual([undefined, "rest", "rest"]);
    expect(el.querySelector("[data-chips]")).toBeNull();
  });

  it("a press opens a card and another closes it; several can be open", () => {
    const el = render(<Cards />);
    const [a, b] = heads(el);
    act(() => a.click());
    expect(card(el, 1).dataset.state).toBe("open");
    expect(a.getAttribute("aria-expanded")).toBe("true");
    act(() => b.click());
    expect(states(el)).toEqual([undefined, "open", "open"]);
    act(() => a.click());
    expect(states(el)).toEqual([undefined, "rest", "open"]);
    expect(a.getAttribute("aria-expanded")).toBe("false");
  });

  it("an open card's chips are heard, not hidden, and Escape leaves it open", () => {
    const el = render(<Cards />);
    act(() => heads(el)[0].click());
    const chips = card(el, 1).querySelector<HTMLElement>("[data-chips]")!;
    expect(chips.hasAttribute("aria-hidden")).toBe(false);
    expect(chips.hidden).toBe(false);
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(card(el, 1).dataset.state).toBe("open");
  });

  it("listens for no key and leaves nothing behind when unmounted", () => {
    const add = vi.spyOn(document, "addEventListener");
    const el = render(<Cards />);
    point(heads(el)[1], "pointerenter");
    act(() => heads(el)[1].click());
    expect(add.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(0);
    const errors = vi.spyOn(console, "error");
    const h = hosts.splice(0)[0];
    act(() => h.root.unmount());
    h.el.remove();
    expect(vi.getTimerCount()).toBe(0);
    expect(errors).not.toHaveBeenCalled();
  });

  it("the switch reports onSwitch and opens nothing", () => {
    const onSwitch = vi.fn();
    const el = render(<Cards onSwitch={onSwitch} />);
    act(() => (el.querySelectorAll('[role="switch"]')[1] as HTMLElement).click());
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(card(el, 1).dataset.state).toBe("rest");
  });

  it("the switch is named for the system", () => {
    const el = render(<Cards />);
    expect([...el.querySelectorAll('[role="switch"]')].map((s) => s.textContent)).toEqual(["Caltrain on the map", "BART on the map", "VTA light rail on the map"]);
  });

  it("a card taken out of the list leaves the others as they were", () => {
    const el = render(<Cards />);
    act(() => heads(el)[1].click());
    act(() => hosts[0].root.render(<Cards without={["bart"]} />));
    expect(el.querySelector('[data-system-card="vta"]')!.getAttribute("data-state")).toBe("open");
    act(() => hosts[0].root.render(<Cards />));
    expect(states(el)).toEqual([undefined, "rest", "open"]);
  });

  it("missing: the switch is disabled, and with no lines there is nothing to open", () => {
    const el = render(<Cards missing={2} />);
    expect((el.querySelectorAll('[role="switch"]')[2] as HTMLButtonElement).disabled).toBe(true);
    expect(card(el, 2).querySelector("button[aria-expanded]")).toBeNull();
    expect(card(el, 2).dataset.missing).toBe("true");
  });

  it("Caltrain, one line and no chips, has no disclosure: its head is words, with no chevron and no state", () => {
    const el = render(<Cards />);
    const c = card(el, 0);
    expect(c.querySelector("button[aria-expanded]")).toBeNull();
    expect(c.hasAttribute("data-state")).toBe(false);
    expect(c.querySelector("svg + svg, [aria-controls]")).toBeNull();
    expect(c.querySelector("[data-head]")!.textContent).toBe("Caltrain, 11 trains · positions from 511");
    expect(c.querySelector("[data-head]")!.tagName).toBe("SPAN");
    // Its only control is the switch: head, then switch, for each card; Caltrain's switch comes first.
    const order = [...el.querySelectorAll<HTMLElement>("button")].map((b) => (b.getAttribute("role") === "switch" ? "switch" : "head"));
    expect(order).toEqual(["switch", "head", "switch", "head", "switch"]);
  });
});

describe("SystemCard markup", () => {
  const chips = chipsOf("BART", ["Yellow", "Orange"]);
  const one = (p: Partial<Parameters<typeof SystemCard>[0]> = {}) => (
    <SystemCard
      system="bart" name="BART" note="6 lines · 38 trains · estimated from BART’s stop times" on onSwitch={() => {}}
      state="rest" onToggle={() => {}} chips={chips} {...p}
    />
  );

  it("the root says the system, the state and on; the head is the name then the note, and controls the chips", () => {
    const el = render(one({ state: "open" }));
    const root = el.querySelector<HTMLElement>("[data-system-card]")!;
    expect(root.dataset.systemCard).toBe("bart");
    expect(root.dataset.state).toBe("open");
    expect(root.dataset.on).toBe("true");
    expect(root.hasAttribute("data-missing")).toBe(false);
    const head = heads(el)[0];
    expect(head.textContent!.replace(/\s+/g, " ")).toBe("BART, 6 lines · 38 trains · estimated from BART’s stop times");
    const held = el.querySelector<HTMLElement>("[data-chips]")!;
    expect(head.getAttribute("aria-controls")).toBe(held.id);
    // The switch sits beside the head, never inside it.
    expect(head.querySelector('[role="switch"]')).toBeNull();
    expect(el.querySelector('[role="switch"]')!.getAttribute("aria-checked")).toBe("true");
  });

  it("an opened card holds its chips and nothing else: no key, no region, no headings", () => {
    const el = render(one({ state: "open" }));
    const held = el.querySelector<HTMLElement>("[data-chips]")!;
    expect(held.children).toHaveLength(1);
    expect(held.firstElementChild!.getAttribute("aria-label")).toBe("BART lines on the map");
    expect(el.querySelector('[role="region"], h5, h6, ul')).toBeNull();
  });

  it("at rest the chips are not rendered and the element the head controls is hidden; off and missing say so on the root", () => {
    const el = render(one({ on: false }));
    const held = el.querySelector<HTMLElement>(`#${CSS.escape(heads(el)[0].getAttribute("aria-controls")!)}`)!;
    expect(held.hidden).toBe(true);
    expect(held.childElementCount).toBe(0);
    expect(heads(el)[0].getAttribute("aria-expanded")).toBe("false");
    expect(el.querySelector<HTMLElement>("[data-system-card]")!.dataset.on).toBe("false");
    const missing = render(one({ on: false, missing: true, note: "Not in this week’s data", chips: undefined }));
    expect(missing.querySelector<HTMLElement>("[data-system-card]")!.dataset.missing).toBe("true");
  });

  it("an action is a word and its own button under the note", () => {
    const onAction = vi.fn();
    const el = render(one({ action: { note: "Off screen", label: "Show it", onAction } }));
    const button = [...el.querySelectorAll("button")].find((b) => b.textContent === "Show it")!;
    expect(button).toBeTruthy();
    expect(heads(el)[0].contains(button)).toBe(false);
    expect(el.textContent).toContain("Off screen");
    act(() => button.click());
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("its line chips come after the switch in the tab order", () => {
    const el = render(one({ state: "open" }));
    const group = el.querySelector<HTMLElement>("[data-chips] [role=group]")!;
    expect([...group.querySelectorAll("button")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    const order = [...el.querySelectorAll<HTMLElement>("button, [role=switch], input")].map((b) => b.closest("[data-chips]") ? "chip" : b.getAttribute("aria-expanded") !== null ? "head" : "switch");
    expect(order).toEqual(["head", "switch", "chip", "chip"]);
  });

  it("renders on the server: at rest without chips, open with them, and with none no button", () => {
    const rest = renderToString(one());
    expect(rest).not.toContain("BART lines on the map");
    expect(rest).toContain('aria-expanded="false"');
    const open = renderToString(one({ state: "open" }));
    expect(open).toContain("BART lines on the map");
    expect(open).toContain('aria-expanded="true"');
    const none = renderToString(one({ chips: undefined, system: "caltrain", name: "Caltrain" }));
    expect(none).not.toContain("aria-expanded");
    expect(none).not.toContain("data-state");
  });
});
