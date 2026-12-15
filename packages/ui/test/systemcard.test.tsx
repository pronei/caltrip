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
const point = (el: Element, type: "pointerenter" | "pointerover" | "mouseenter" | "mouseover") =>
  act(() => {
    el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { pointerType: "mouse", bubbles: type === "pointerover" }) : new MouseEvent(type, { bubbles: type === "mouseover" }));
  });

// The owner's review, 2026-12-15: no card opens on hover. Cards open and close only by pressing their head.
describe("useSystemCards and SystemCard", () => {
  it("resting a pointer on a head, however long, opens nothing and adds no timer", () => {
    const el = render(<Cards />);
    for (const h of heads(el)) for (const type of ["pointerenter", "pointerover", "mouseenter", "mouseover"] as const) point(h, type);
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(5_000));
    expect(states(el)).toEqual(["rest", "rest", "rest"]);
    expect(el.querySelector('[role="region"]')).toBeNull();
  });

  it("a press opens a card and another closes it; several can be open", () => {
    const el = render(<Cards />);
    const [a, b] = heads(el);
    act(() => a.click());
    expect(card(el, 0).dataset.state).toBe("open");
    expect(a.getAttribute("aria-expanded")).toBe("true");
    act(() => b.click());
    expect(states(el)).toEqual(["open", "open", "rest"]);
    act(() => a.click());
    expect(states(el)).toEqual(["rest", "open", "rest"]);
    expect(a.getAttribute("aria-expanded")).toBe("false");
  });

  it("an open key is announced, not hidden, and Escape leaves it open", () => {
    const el = render(<Cards />);
    act(() => heads(el)[0].click());
    expect(el.querySelector('[role="region"]')!.hasAttribute("aria-hidden")).toBe(false);
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(card(el, 0).dataset.state).toBe("open");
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
    act(() => (el.querySelector('[role="switch"]') as HTMLElement).click());
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(card(el, 0).dataset.state).toBe("rest");
  });

  it("the key is a region named for the system, and the switch is named the same", () => {
    const el = render(<Cards />);
    act(() => heads(el)[1].click());
    expect(el.querySelector('[role="region"]')!.getAttribute("aria-label")).toBe("BART on the map");
    expect(el.querySelectorAll('[role="switch"]')[1].textContent).toContain("BART on the map");
  });

  it("a card taken out of the list leaves the others as they were", () => {
    const el = render(<Cards />);
    act(() => heads(el)[2].click());
    act(() => hosts[0].root.render(<Cards without={["bart"]} />));
    expect(el.querySelector('[data-system-card="vta"]')!.getAttribute("data-state")).toBe("open");
    act(() => hosts[0].root.render(<Cards />));
    expect(states(el)).toEqual(["rest", "rest", "open"]);
  });

  it("missing: the switch is disabled and the key still opens", () => {
    const el = render(<Cards missing={2} />);
    expect((el.querySelectorAll('[role="switch"]')[2] as HTMLButtonElement).disabled).toBe(true);
    act(() => heads(el)[2].click());
    expect(card(el, 2).dataset.state).toBe("open");
  });
});

describe("SystemCard markup", () => {
  const one = (p: Partial<Parameters<typeof SystemCard>[0]> = {}) => (
    <SystemCard
      system="bart" name="BART" note="38 trains · estimated from BART’s stop times" on onSwitch={() => {}}
      state="rest" onToggle={() => {}} legend={LEGEND} {...p}
    />
  );

  it("the root says the system, the state and on; the head is the name then the note, and controls the key", () => {
    const el = render(one({ state: "open" }));
    const root = el.querySelector<HTMLElement>("[data-system-card]")!;
    expect(root.dataset.systemCard).toBe("bart");
    expect(root.dataset.state).toBe("open");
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
    const el = render(one({ state: "open", legend: { ...LEGEND, noLive: "No live data right now: its lines and stations show, and no trains." } }));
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

  it("its line chips show only open, after the switch, in place of the key's list of lines", () => {
    const chips = (
      <div role="group" aria-label="BART lines on the map">
        <Chip label="Yellow" color="#ffff33" pressed onPress={() => {}} />
        <Chip label="Orange" color="#ff9933" pressed={false} onPress={() => {}} />
      </div>
    );
    const rest = render(one({ chips }));
    expect(rest.querySelector("[data-chips]")).toBeNull();

    const el = render(one({ chips, state: "open" }));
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

  it("without chips, open still lists the lines in the key", () => {
    const el = render(one({ state: "open" }));
    expect(el.querySelector("[data-chips]")).toBeNull();
    expect(el.querySelector("[role=region]")!.textContent).toContain("Yellow");
  });

  it("renders on the server: at rest without a key, open with it", () => {
    expect(renderToString(one())).not.toContain('role="region"');
    const open = renderToString(one({ state: "open" }));
    expect(open).toContain('role="region"');
    expect(open).toContain('aria-expanded="true"');
  });
});
