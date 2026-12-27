import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemindButton, RemindNote, SavedTrip, type RemindState } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
const render = (el: ReactElement) => act(() => root.render(el));
const noop = () => {};
const button = () => host.querySelector("button")!;
const show = (state: RemindState, at = "18:10", onPress: () => void = noop) => render(<RemindButton state={state} at={at} onPress={onPress} />);
const MOTION = /\bct-(arrive|arrive-solid|depart|fade|swing|signal|signal-once|stagger)\b/;
const moving = () => [...host.querySelectorAll("[class]")].filter((e) => MOTION.test(e.getAttribute("class")!));

const LABELS: [RemindState, string][] = [
  ["rest", "Remind me"],
  ["asking", "Allow notifications…"],
  ["saving", "Setting…"],
  ["set", "Reminder · 6:10 PM"],
  ["blocked", "Notifications are off"],
  ["unavailable", "Can't remind here"],
  ["offline", "Offline"],
  ["failed", "Couldn't set it"],
];
const BUSY = ["asking", "saving", "offline"];

describe("RemindButton", () => {
  it.each(LABELS)("%s reads %s", (state, label) => {
    show(state);
    expect(button().textContent).toBe(label);
    expect(button().getAttribute("aria-pressed")).toBe(state === "set" ? "true" : null);
    expect(button().getAttribute("aria-disabled")).toBe(BUSY.includes(state) ? "true" : null);
    // Never the disabled attribute: a busy button keeps focus.
    expect(button().disabled).toBe(false);
  });

  it.each(LABELS)("%s: a press calls onPress unless busy", (state) => {
    const onPress = vi.fn();
    show(state, "18:10", onPress);
    act(() => button().click());
    expect(onPress).toHaveBeenCalledTimes(BUSY.includes(state) ? 0 : 1);
  });

  it.each(LABELS)("%s, disabled: says so, takes no press and can still be focused", (state, label) => {
    const onPress = vi.fn();
    render(<RemindButton state={state} at="18:10" onPress={onPress} disabled />);
    expect(button().textContent).toBe(label);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect(button().disabled).toBe(false);
    act(() => button().click());
    expect(onPress).not.toHaveBeenCalled();
    button().focus();
    expect(document.activeElement).toBe(button());
  });

  it("disabled looks as offline does", () => {
    show("offline");
    const offline = button().className;
    render(<RemindButton key="d" state="unavailable" onPress={noop} disabled />);
    expect(button().className).toBe(offline);
  });

  it("holds its width with every label in hidden copies that carry no text", () => {
    show("rest");
    const sizers = [...host.querySelectorAll<HTMLElement>("[data-label]")];
    const all = sizers.map((e) => e.dataset.label).join("\n");
    for (const [state, label] of LABELS) if (state !== "set") expect(all.split("\n")).toContain(label);
    expect(all).toContain("Reminder · ");
    for (const e of sizers) expect(e.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the time as a <time>, and does without one", () => {
    show("set");
    expect(host.querySelector("time")!.getAttribute("datetime")).toBe("18:10");
    render(<RemindButton state="set" onPress={noop} />);
    expect(button().textContent).toBe("Reminder set");
  });

  it.each(LABELS)("nothing moves when it mounts as %s", (state) => {
    show(state);
    expect(moving()).toEqual([]);
    // Nor on a later commit that changes nothing.
    show(state);
    expect(moving()).toEqual([]);
  });

  it("rest to asking: the old word departs, the new one arrives", () => {
    show("rest");
    show("asking");
    expect(host.querySelector(".ct-depart")!.getAttribute("data-label")).toBe("Remind me");
    expect(host.querySelector(".ct-arrive")!.textContent).toBe("Allow notifications…");
    expect(host.querySelector(".ct-swing")).toBeNull();
  });

  it("into set: one swing, one ring, and the time travels without fading", () => {
    show("saving");
    show("set");
    expect(host.querySelectorAll("svg.ct-swing").length).toBe(1);
    expect(host.querySelectorAll(".ct-signal-once").length).toBe(1);
    expect(host.querySelector(".ct-signal")).toBeNull();
    const time = host.querySelector("time")!;
    expect(time.closest(".ct-arrive-solid")).not.toBeNull();
    expect(time.closest(".ct-arrive, .ct-fade, .ct-depart")).toBeNull();
    expect(host.querySelector(".ct-depart")).toBeNull();
  });

  it("the time does not fade on its way out", () => {
    show("set");
    show("rest");
    expect(host.querySelector(".ct-depart")).toBeNull();
    expect(button().textContent).toBe("Remind me");
  });

  it("ticks once on set, never on mount", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: true }, configurable: true });
    try {
      show("set");
      expect(vibrate).not.toHaveBeenCalled();
      show("rest");
      show("set");
      show("set", "18:05");
      expect(vibrate.mock.calls).toEqual([[10]]);
    } finally {
      Reflect.deleteProperty(navigator, "vibrate");
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  it("a changed lead rolls the time 8px", () => {
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    const animate = vi.fn(() => ({ cancel: noop, playState: "finished", addEventListener: noop }));
    proto.animate = animate;
    try {
      show("set");
      show("set", "18:05");
      expect(host.querySelector("time")!.textContent).toBe("6:05 PM");
      expect((animate.mock.calls as unknown[][])[0][0]).toEqual([{ transform: "translateY(-8px)" }, { transform: "none" }]);
    } finally {
      delete proto.animate;
    }
  });

  it("renders on the server", () => {
    expect(renderToString(<RemindButton state="rest" onPress={noop} />)).toContain("Remind me");
  });

  it("its ring and its leaving word are not drawn under reduced motion", () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/RemindButton/RemindButton.module.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*\.ring, \.out \{ display: none; \}/);
  });
});

describe("RemindNote", () => {
  const LEADS = [5, 10, 15, 20, 30];
  const status = () => host.querySelector('[role="status"]')!;
  const radios = () => [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  it("is an empty status region at rest", () => {
    render(<RemindNote state="rest" lead={10} leads={LEADS} onLeadChange={noop} />);
    expect(status().textContent).toBe("");
  });

  it("set: says when it rings and opens the leads behind Change", () => {
    const onLeadChange = vi.fn();
    render(<RemindNote state="set" lead={10} leads={LEADS} onLeadChange={onLeadChange} />);
    expect(status().querySelector("p")!.textContent).toBe("Rings 10 min before it leaves");
    const change = button();
    const panel = document.getElementById(change.getAttribute("aria-controls")!)!;
    expect(change.textContent).toBe("Change how long before");
    expect(change.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    act(() => change.click());
    expect(change.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector("legend")!.textContent).toBe("Minutes before it leaves");
    expect(radios().map((r) => r.closest("label")!.textContent)).toEqual(["5 min", "10 min", "15 min", "20 min", "30 min"]);
    expect(new Set(radios().map((r) => r.name)).size).toBe(1);
    expect(radios().find((r) => r.checked)!.value).toBe("10");
    act(() => radios()[2].click());
    expect(onLeadChange).toHaveBeenCalledWith(15);
  });

  it("starts closed again for the next reminder", () => {
    const at = (state: RemindState) => render(<RemindNote state={state} lead={10} leads={LEADS} onLeadChange={noop} />);
    at("set");
    act(() => button().click());
    at("rest");
    expect(status().textContent).toBe("");
    at("set");
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("offers no Change without leads or a handler", () => {
    render(<RemindNote state="set" lead={10} />);
    expect(host.querySelector("button, fieldset")).toBeNull();
  });

  it("no sentence with a time or minutes fades, whatever the state it comes with", () => {
    render(<RemindNote state="rest" lead={10} />);
    for (const [state, help] of [["set", "6:10 PM counts 511's live times."], ["failed", "It leaves in 6 min, too soon."], ["set", "By the timetable, 6:10 PM."]] as const) {
      render(<RemindNote state={state} lead={10} help={help} />);
      const p = [...host.querySelectorAll("p")].find((e) => e.textContent === help)!;
      expect(p.classList.contains("ct-arrive-solid")).toBe(true);
      const timed = [...host.querySelectorAll(".ct-fade, .ct-arrive")].filter((e) => /\d+:\d\d|\d+ min/.test(e.textContent!));
      expect(timed).toEqual([]);
    }
  });

  it("the lead choices travel in solid and close at once: no figure fades", () => {
    const fading = () => [...host.querySelectorAll(".ct-fade, .ct-arrive, .ct-depart")].filter((e) => /\d/.test(e.textContent!));
    render(<RemindNote state="set" lead={10} leads={LEADS} onLeadChange={noop} />);
    const panel = host.querySelector("fieldset")!;
    act(() => button().click());
    expect(panel.hidden).toBe(false);
    expect(panel.classList.contains("ct-arrive-solid")).toBe(true);
    expect(fading()).toEqual([]);
    act(() => button().click());
    expect(panel.hidden).toBe(true);
    expect(fading()).toEqual([]);
    render(<RemindNote state="failed" lead={10} leads={[5]} onLeadChange={noop} />);
    expect(radios().length).toBe(1);
    expect(fading()).toEqual([]);
  });

  it("the calendar link is a real download", () => {
    render(<RemindNote state="blocked" lead={10} help="Notifications are off." calendarHref="blob:x" calendarDownload="caltrip-train-526.ics" />);
    const a = host.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("blob:x");
    expect(a.getAttribute("download")).toBe("caltrip-train-526.ics");
    expect(a.textContent).toBe("Add to calendar");
    expect(status().contains(a)).toBe(true);
  });

  it("failed: retries, and shows the leads that still fit", () => {
    const onRetry = vi.fn();
    render(<RemindNote state="failed" lead={10} leads={[5]} onLeadChange={noop} help="Too soon." onRetry={onRetry} />);
    act(() => button().click());
    expect(button().textContent).toBe("Try again");
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(radios().map((r) => [r.value, r.checked])).toEqual([["5", false]]);
    expect(host.querySelector("fieldset")!.hidden).toBe(false);
  });

  it("nothing moves on mount", () => {
    render(<RemindNote state="set" lead={10} leads={LEADS} onLeadChange={noop} help="x" />);
    expect(moving().filter((e) => !(e as HTMLElement).hidden)).toEqual([]);
  });
});

describe("SavedTrip remind", () => {
  const trip = {
    from: "San Francisco", to: "Palo Alto", train: 526, service: "express" as const, departs: "18:20", arrives: "18:59",
    stops: [{ name: "Palo Alto", time: "18:59", isYours: true }], fare: "$8.50", now: new Date("2026-10-23T00:57:00Z"),
  };
  it("draws the button and the note, and ignores the deprecated props", () => {
    const onRemind = vi.fn();
    const onPress = vi.fn();
    render(<SavedTrip {...trip} onRemind={onRemind} reminded remind={{ button: { state: "rest", onPress }, note: { state: "rest", lead: 10, help: "Hello." } }} />);
    const b = [...host.querySelectorAll("button")].find((x) => x.textContent === "Remind me")!;
    act(() => b.click());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRemind).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain("Reminder set");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Hello.");
  });
  it("keeps the deprecated props working", () => {
    render(<SavedTrip {...trip} reminded onRemind={noop} />);
    expect([...host.querySelectorAll("button")].some((x) => x.textContent === "Reminder set" && x.getAttribute("aria-pressed") === "true")).toBe(true);
  });
});
