import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Chip, SystemCard, TrainMark, useSystemCards, type SystemKey, type SystemLegend } from "../src";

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

const SYSTEMS: { id: SystemKey; name: string; note: string }[] = [
  { id: "caltrain", name: "Caltrain", note: "11 trains · positions from 511" },
  { id: "bart", name: "BART", note: "38 trains · estimated from BART’s stop times" },
  { id: "vta", name: "VTA light rail", note: "21 trains · positions from 511" },
];
const LEGEND: SystemLegend = {
  lines: [{ name: "Yellow", color: "#ffff33" }, { name: "Orange", color: "#ff9933" }],
  linesNote: "Each in its own colour while BART is the only system on.",
  marksHead: "Trains",
  marks: [{ mark: <TrainMark state="estimated" system="bart" />, label: "Estimated: BART publishes stop times, not positions" }],
  stops: [{ mark: <span />, label: "BART station" }],
  how: "BART’s stop times, every 30 seconds",
};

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
          onHead={(over) => cards.head(sys.id, over)}
          onToggle={() => cards.toggle(sys.id)}
          legend={LEGEND}
        />
      ))}
    </div>
  );
}

const heads = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>("[data-system-card] button[aria-controls]")];
const card = (el: HTMLElement, i: number) => el.querySelectorAll<HTMLElement>("[data-system-card]")[i];
const states = (el: HTMLElement) => [0, 1, 2].map((i) => card(el, i).dataset.state);
const mouse = (el: Element, type: "pointerenter" | "pointerleave", pointerType = "mouse") =>
  act(() => { el.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: false })); });

describe("useSystemCards and SystemCard", () => {
  it("resting on a head for 150 ms peeks it, and leaving closes it", () => {
    const el = render(<Cards />); const head = heads(el)[1];
    mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(149));
    expect(card(el, 1).dataset.state).toBe("rest");
    act(() => vi.advanceTimersByTime(1));
    expect(card(el, 1).dataset.state).toBe("peek");
    mouse(head, "pointerleave");
    expect(card(el, 1).dataset.state).toBe("rest");
  });

  it("sweeping across heads faster than the rest opens none", () => {
    const el = render(<Cards />);
    for (const h of heads(el)) { mouse(h, "pointerenter"); act(() => vi.advanceTimersByTime(100)); mouse(h, "pointerleave"); }
    act(() => vi.advanceTimersByTime(500));
    expect(states(el)).toEqual(["rest", "rest", "rest"]);
  });

  it("entering another head before the rest never peeks the first, and only one card peeks at a time", () => {
    const el = render(<Cards />); const [a, b] = heads(el);
    // The pointer is on two heads at once only if a leave goes missing: the first still never peeks.
    mouse(a, "pointerenter"); act(() => vi.advanceTimersByTime(100));
    mouse(b, "pointerenter"); act(() => vi.advanceTimersByTime(149));
    expect(states(el)).toEqual(["rest", "rest", "rest"]);
    act(() => vi.advanceTimersByTime(1));
    expect(states(el)).toEqual(["rest", "peek", "rest"]);
    mouse(a, "pointerenter");
    expect(states(el)).toEqual(["rest", "rest", "rest"]);
    act(() => vi.advanceTimersByTime(150));
    expect(states(el)).toEqual(["peek", "rest", "rest"]);
  });

  it("a click pins; another unpins and does not peek until the pointer has left", () => {
    const el = render(<Cards />); const head = heads(el)[0];
    mouse(head, "pointerenter"); act(() => head.click());
    expect(card(el, 0).dataset.state).toBe("pinned");
    expect(head.getAttribute("aria-expanded")).toBe("true");
    act(() => head.click()); act(() => vi.advanceTimersByTime(500));
    expect(card(el, 0).dataset.state).toBe("rest");
    mouse(head, "pointerleave"); mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 0).dataset.state).toBe("peek");
  });

  it("a click while peeking pins in place; a pinned card never peeks, and several can be pinned", () => {
    const el = render(<Cards />); const [a, b] = heads(el);
    mouse(a, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 0).dataset.state).toBe("peek");
    act(() => a.click());
    expect(card(el, 0).dataset.state).toBe("pinned");
    mouse(a, "pointerleave"); mouse(a, "pointerenter"); act(() => vi.advanceTimersByTime(500));
    expect(card(el, 0).dataset.state).toBe("pinned");
    mouse(a, "pointerleave");
    act(() => b.click());
    expect(states(el)).toEqual(["pinned", "pinned", "rest"]);
  });

  it("a toggle from the keyboard, with no pointer on the head, leaves the next pointing free to peek", () => {
    const el = render(<Cards />); const head = heads(el)[2];
    act(() => head.click()); act(() => head.click()); act(() => vi.advanceTimersByTime(500));
    mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 2).dataset.state).toBe("peek");
  });

  it("a peek is not announced as expanded", () => {
    const el = render(<Cards />); mouse(heads(el)[0], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(heads(el)[0].getAttribute("aria-expanded")).toBe("false");
    expect(el.querySelector('[role="region"]')!.getAttribute("aria-hidden")).toBe("true");
  });

  it("the switch reports onSwitch and neither peeks nor pins", () => {
    const onSwitch = vi.fn(); const el = render(<Cards onSwitch={onSwitch} />);
    act(() => (el.querySelector('[role="switch"]') as HTMLElement).click());
    act(() => vi.advanceTimersByTime(500));
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(card(el, 0).dataset.state).toBe("rest");
  });

  it("a touch or pen entering a head never peeks", () => {
    const el = render(<Cards />);
    mouse(heads(el)[0], "pointerenter", "touch"); act(() => vi.advanceTimersByTime(500));
    expect(card(el, 0).dataset.state).toBe("rest");
    mouse(heads(el)[1], "pointerenter", "pen"); act(() => vi.advanceTimersByTime(500));
    expect(card(el, 1).dataset.state).toBe("rest");
  });

  it("a mouse after a touch on the same device still peeks", () => {
    const el = render(<Cards />);
    mouse(heads(el)[0], "pointerenter", "touch"); mouse(heads(el)[0], "pointerleave", "touch");
    mouse(heads(el)[0], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 0).dataset.state).toBe("peek");
  });

  it("the key is a region named for the system, and the switch is named the same", () => {
    const el = render(<Cards />); act(() => heads(el)[1].click());
    expect(el.querySelector('[role="region"]')!.getAttribute("aria-label")).toBe("BART on the map");
    expect(el.querySelectorAll('[role="switch"]')[1].textContent).toContain("BART on the map");
  });

  it("Escape closes a peek wherever focus is, and that card stays closed until the pointer leaves and comes back", () => {
    const el = render(<Cards />); const head = heads(el)[1];
    mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 1).dataset.state).toBe("peek");
    act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
    expect(card(el, 1).dataset.state).toBe("peek");
    act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(card(el, 1).dataset.state).toBe("rest");
    act(() => vi.advanceTimersByTime(500));
    expect(card(el, 1).dataset.state).toBe("rest");
    mouse(head, "pointerleave"); mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 1).dataset.state).toBe("peek");
  });

  it("Escape never unpins", () => {
    const el = render(<Cards />);
    act(() => heads(el)[0].click());
    mouse(heads(el)[1], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(states(el)).toEqual(["pinned", "peek", "rest"]);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(states(el)).toEqual(["pinned", "rest", "rest"]);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(states(el)).toEqual(["pinned", "rest", "rest"]);
  });

  it("listens for Escape only while a card peeks", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const keydowns = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === "keydown");
    const el = render(<Cards />); const head = heads(el)[0];
    act(() => head.click()); act(() => head.click()); act(() => vi.advanceTimersByTime(500));
    expect(keydowns(add)).toHaveLength(0);
    mouse(head, "pointerleave"); mouse(head, "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(keydowns(add)).toHaveLength(1);
    mouse(head, "pointerleave");
    expect(keydowns(remove)).toHaveLength(1);
    expect(keydowns(remove)[0][1]).toBe(keydowns(add)[0][1]);
  });

  it("unmounted during a pending rest: no timer is left and nothing fires", () => {
    const el = render(<Cards />);
    mouse(heads(el)[1], "pointerenter");
    expect(vi.getTimerCount()).toBe(1);
    const errors = vi.spyOn(console, "error");
    const h = hosts.splice(0)[0];
    act(() => h.root.unmount());
    h.el.remove();
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(500));
    expect(errors).not.toHaveBeenCalled();
  });

  it("unmounted during a peek: the Escape listener goes with it", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const keydowns = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === "keydown");
    const el = render(<Cards />);
    mouse(heads(el)[1], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 1).dataset.state).toBe("peek");
    expect(keydowns(add)).toHaveLength(1);
    const h = hosts.splice(0)[0];
    act(() => h.root.unmount());
    h.el.remove();
    expect(keydowns(remove).map(([, fn]) => fn)).toContain(keydowns(add)[0][1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  // A removed element never fires pointerleave: the card says the pointer has gone as it unmounts.
  describe("a card removed while the pointer is on its head", () => {
    const keydowns = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter(([type]) => type === "keydown");
    const rerender = (el: ReactElement) => act(() => hosts[0].root.render(el));

    it("during its rest: it never peeks, and no timer or listener is left", () => {
      const add = vi.spyOn(document, "addEventListener");
      const el = render(<Cards />);
      mouse(heads(el)[1], "pointerenter");
      rerender(<Cards without={["bart"]} />);
      expect(vi.getTimerCount()).toBe(0);
      act(() => vi.advanceTimersByTime(150));
      expect(keydowns(add)).toHaveLength(0);
      // Back in the list, it is at rest, and the next pointing peeks as usual.
      rerender(<Cards />);
      expect(states(el)).toEqual(["rest", "rest", "rest"]);
      mouse(heads(el)[1], "pointerenter"); act(() => vi.advanceTimersByTime(150));
      expect(states(el)).toEqual(["rest", "peek", "rest"]);
    });

    it("while it peeks: the peek ends and the Escape listener goes", () => {
      const add = vi.spyOn(document, "addEventListener");
      const remove = vi.spyOn(document, "removeEventListener");
      const el = render(<Cards />);
      mouse(heads(el)[1], "pointerenter"); act(() => vi.advanceTimersByTime(150));
      expect(keydowns(add)).toHaveLength(1);
      rerender(<Cards without={["bart"]} />);
      expect(keydowns(remove).map(([, fn]) => fn)).toContain(keydowns(add)[0][1]);
      rerender(<Cards />);
      expect(states(el)).toEqual(["rest", "rest", "rest"]);
    });

    it("another card's peek is left alone", () => {
      const el = render(<Cards />);
      mouse(heads(el)[2], "pointerenter"); act(() => vi.advanceTimersByTime(150));
      // The pointer moved on from BART's head before BART went: only VTA's head has it.
      rerender(<Cards without={["bart"]} />);
      expect(el.querySelector('[data-system-card="vta"]')!.getAttribute("data-state")).toBe("peek");
    });
  });

  it("missing: the switch is disabled and the key still opens", () => {
    const el = render(<Cards missing={2} />);
    expect((el.querySelectorAll('[role="switch"]')[2] as HTMLButtonElement).disabled).toBe(true);
    act(() => heads(el)[2].click());
    expect(card(el, 2).dataset.state).toBe("pinned");
  });
});

describe("SystemCard markup", () => {
  const one = (p: Partial<Parameters<typeof SystemCard>[0]> = {}) => (
    <SystemCard
      system="bart" name="BART" note="38 trains · estimated from BART’s stop times" on onSwitch={() => {}}
      state="rest" onHead={() => {}} onToggle={() => {}} legend={LEGEND} {...p}
    />
  );

  it("the root says the system, the state and on; the head is the name then the note, and controls the key", () => {
    const el = render(one({ state: "pinned" }));
    const root = el.querySelector<HTMLElement>("[data-system-card]")!;
    expect(root.dataset.systemCard).toBe("bart");
    expect(root.dataset.state).toBe("pinned");
    expect(root.dataset.on).toBe("true");
    expect(root.hasAttribute("data-missing")).toBe(false);
    const head = heads(el)[0];
    expect(head.textContent!.replace(/\s+/g, " ")).toBe("BART, 38 trains · estimated from BART’s stop times");
    const key = el.querySelector('[role="region"]')!;
    expect(head.getAttribute("aria-controls")).toBe(key.id);
    expect(key.hasAttribute("aria-hidden")).toBe(false);
    // The switch sits beside the head, never inside it.
    expect(head.querySelector('[role="switch"]')).toBeNull();
    expect(el.querySelector('[role="switch"]')!.getAttribute("aria-checked")).toBe("true");
  });

  it("at rest the key is not rendered; off and missing say so on the root", () => {
    const el = render(one({ on: false }));
    expect(el.querySelector('[role="region"]')).toBeNull();
    expect(heads(el)[0].getAttribute("aria-expanded")).toBe("false");
    expect(el.querySelector<HTMLElement>("[data-system-card]")!.dataset.on).toBe("false");
    const missing = render(one({ on: false, missing: true, note: "Not in this week’s data" }));
    expect(missing.querySelector<HTMLElement>("[data-system-card]")!.dataset.missing).toBe("true");
  });

  it("the key holds the lines, the marks, the stops and how often, under their heads", () => {
    const el = render(one({ state: "pinned", legend: { ...LEGEND, noLive: "No live data right now: its lines and stations show, and no trains." } }));
    const key = el.querySelector('[role="region"]')!;
    expect([...key.querySelectorAll("h5")].map((h) => h.textContent)).toEqual(["Lines", "Trains", "Stations"]);
    expect(key.textContent).toContain("Yellow");
    expect(key.textContent).toContain("Each in its own colour while BART is the only system on.");
    expect(key.textContent).toContain("Estimated: BART publishes stop times, not positions");
    expect(key.textContent).toContain("No live data right now: its lines and stations show, and no trains.");
    expect(key.textContent).toContain("BART station");
    expect(key.textContent).toContain("BART’s stop times, every 30 seconds");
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

  it("its line chips show only pinned open, after the switch, in place of the key's list of lines", () => {
    const chips = (
      <div role="group" aria-label="BART lines on the map">
        <Chip label="Yellow" color="#ffff33" pressed onPress={() => {}} />
        <Chip label="Orange" color="#ff9933" pressed={false} onPress={() => {}} />
      </div>
    );
    const rest = render(one({ chips }));
    expect(rest.querySelector("[data-chips]")).toBeNull();
    const peek = render(one({ chips, state: "peek" }));
    expect(peek.querySelector("[data-chips]")).toBeNull();
    expect(peek.querySelector("[role=region]")!.textContent).toContain("Yellow");

    const el = render(one({ chips, state: "pinned" }));
    const group = el.querySelector<HTMLElement>("[data-chips] [role=group]")!;
    expect(group.getAttribute("aria-label")).toBe("BART lines on the map");
    expect([...group.querySelectorAll("button")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    // Tab order: the head, the switch, then the chips; the key below lists no lines but keeps their note.
    const order = [...el.querySelectorAll<HTMLElement>("button, [role=switch], input")].map((b) => b.closest("[data-chips]") ? "chip" : b.getAttribute("aria-expanded") !== null ? "head" : "switch");
    expect(order).toEqual(["head", "switch", "chip", "chip"]);
    const key = el.querySelector<HTMLElement>("[role=region]")!;
    expect(key.querySelector("ul")?.textContent ?? "").not.toContain("Yellow");
    expect(key.textContent).toContain(LEGEND.linesNote);
  });

  it("without chips, pinned open still lists the lines in the key", () => {
    const el = render(one({ state: "pinned" }));
    expect(el.querySelector("[data-chips]")).toBeNull();
    expect(el.querySelector("[role=region]")!.textContent).toContain("Yellow");
  });

  it("renders on the server: at rest without a key, pinned with it", () => {
    expect(renderToString(one())).not.toContain('role="region"');
    const pinned = renderToString(one({ state: "pinned" }));
    expect(pinned).toContain('role="region"');
    expect(pinned).toContain('aria-expanded="true"');
  });

  it("a peek whose foot would pass the visible foot of its scroll parent opens upward", () => {
    // jsdom has no layout: stub the scroll parent (0 to 300), each card (64 apart, 60 tall) and the key (200 tall).
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const box = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 360, width: 360, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
      if (this instanceof HTMLElement && this.dataset.scroller !== undefined) return box(0, 300);
      if (this.getAttribute("role") === "region") return box(0, 200);
      const cards = [...document.querySelectorAll("[data-system-card]")];
      const i = cards.indexOf(this);
      return i >= 0 ? box(i * 64, 60) : box(0, 0);
    });
    const el = render(<div data-scroller="" style={{ overflowY: "auto", height: 300 }}><Cards /></div>);
    mouse(heads(el)[0], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 0).dataset.state).toBe("peek");
    expect(card(el, 0).hasAttribute("data-up")).toBe(false);
    mouse(heads(el)[0], "pointerleave"); act(() => vi.advanceTimersByTime(500));
    mouse(heads(el)[2], "pointerenter"); act(() => vi.advanceTimersByTime(150));
    expect(card(el, 2).dataset.state).toBe("peek");
    expect(card(el, 2).dataset.up).toBe("true");
  });
});
