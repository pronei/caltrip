import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

// jsdom has no AnimationEvent, so React would listen for the prefixed webkitAnimationEnd; give it the real name.
vi.hoisted(() => { (globalThis as unknown as Record<string, unknown>).AnimationEvent = class extends Event {}; });

vi.mock("../src/lib/motion/move", async (orig) => ({ ...(await orig<object>()), tick: vi.fn() }));

import { StationPicker, type StationPickerProps, type StationPickerStation } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// Stations from the published GTFS, in line order: a stretch of the line is enough for every rule.
const STATIONS: StationPickerStation[] = [
  { id: "san-francisco", name: "San Francisco", short: "SF", zone: 1, express: true },
  { id: "22nd-street", name: "22nd Street", short: "22nd St", zone: 1, express: true },
  { id: "millbrae", name: "Millbrae", zone: 2, express: true },
  { id: "hayward-park", name: "Hayward Park", zone: 2 },
  { id: "menlo-park", name: "Menlo Park", zone: 3 },
  { id: "palo-alto", name: "Palo Alto", zone: 3, express: true },
  { id: "stanford", name: "Stanford", zone: 3, unserved: "No regular service. Palo Alto is 0.5 mi away." },
  { id: "mountain-view", name: "Mountain View", short: "Mtn View", zone: 3, express: true },
  { id: "san-jose-diridon", name: "San Jose Diridon", short: "SJ Diridon", zone: 4, express: true },
  { id: "tamien", name: "Tamien", zone: 4 },
  { id: "capitol", name: "Capitol", zone: 5 },
  { id: "gilroy", name: "Gilroy", zone: 6 },
];
const SOUTH = ["capitol", "gilroy"], MEETS = ["san-jose-diridon", "tamien"];
const changeAt = (a: string, b: string) => (SOUTH.includes(a) !== SOUTH.includes(b) && !MEETS.includes(SOUTH.includes(a) ? b : a) ? "San Jose Diridon" : null);

const g = globalThis as unknown as Record<string, unknown>;
let wide: boolean;
let origMatchMedia: unknown;
let host: HTMLElement;
let root: Root;
let onChange: Mock<(id: string) => void>;

const render = (props: Partial<StationPickerProps> = {}) => act(() => root.render(createElement(StationPicker, {
  label: "To", name: "to", stations: STATIONS, value: "palo-alto", onChange, other: { id: "san-francisco", label: "From" }, ...props,
})));
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const field = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup]")!;
const options = () => $$("[role=option]").map((o) => o.textContent);
const option = (name: string) => $$("[role=option]").find((o) => o.textContent?.startsWith(name))!;
const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
const typeInto = (el: HTMLInputElement, v: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const filter = () => $<HTMLInputElement>("input[role=combobox]")!;

beforeEach(() => {
  wide = false;
  origMatchMedia = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: q.includes("min-width") ? wide : false });
  onChange = vi.fn<(id: string) => void>();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  g.matchMedia = origMatchMedia;
});

describe("StationPicker", () => {
  it("is the native select in the form before the island hydrates", () => {
    render({ native: true });
    const select = host.querySelector("select")!;
    expect(select.name).toBe("to");
    expect(select.value).toBe("palo-alto");
    expect(select.options).toHaveLength(STATIONS.length);
    expect(host.querySelector(`label[for="${select.id}"]`)?.textContent).toBe("To");
    // A station with no trains can't be picked there either.
    expect([...select.options].find((o) => o.value === "stanford")?.disabled).toBe(true);
    expect(field()).toBeNull();
  });

  it("is a field named by its label and its station, opening a sheet with the list focused on a phone", () => {
    render();
    const button = field();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    const named = button.getAttribute("aria-labelledby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
    expect(named).toBe("To Palo Alto");
    click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const sheet = $("section[role=dialog]")!;
    expect(sheet.querySelector("h2")?.textContent).toBe("To");
    const list = $("[role=listbox]")!;
    expect(document.activeElement).toBe(list);
    // The rider's own station is where the list starts.
    expect(document.getElementById(list.getAttribute("aria-activedescendant")!)?.getAttribute("aria-selected")).toBe("true");
    expect(option("Palo Alto").getAttribute("aria-selected")).toBe("true");
  });

  it("opens a popover with the filter focused from 960px", () => {
    wide = true;
    render();
    click(field());
    expect($("section[role=dialog]")).toBeNull();
    expect(host.querySelector("[role=dialog]")).not.toBeNull();
    expect(document.activeElement).toBe(filter());
  });

  it("lists the whole line in order, zone by zone", () => {
    render();
    click(field());
    expect(options().length).toBe(STATIONS.length);
    expect($$("[role=group]").map((x) => x.getAttribute("aria-labelledby")).map((id) => document.getElementById(id!)?.textContent))
      .toEqual(["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5", "Zone 6"]);
  });

  it("filters on the starts of words in names and short names, keeping line order", () => {
    wide = true;
    render();
    click(field());
    typeInto(filter(), "pa");
    expect(options().map((t) => t!.split("Express")[0])).toEqual(["Hayward Park", "Menlo Park", "Palo Alto"]);
    expect($("[role=status]")?.textContent).toBe("3 stations");
    typeInto(filter(), "mtn");
    expect(options()[0]).toMatch(/^Mountain View/);
    typeInto(filter(), "sj");
    expect(options()[0]).toMatch(/^San Jose Diridon/);
  });

  it("sends a name it doesn't have to place search", () => {
    wide = true;
    render({ placeHref: (q) => `/stations?q=${encodeURIComponent(q)}` });
    click(field());
    typeInto(filter(), "berkeley");
    expect(options()).toEqual([]);
    expect(host.textContent).toContain("No station called “berkeley”");
    expect(host.querySelector<HTMLAnchorElement>("a[href]")?.getAttribute("href")).toBe("/stations?q=berkeley");
  });

  it("says what choosing the other end does, and chooses it", () => {
    render();
    click(field());
    expect(option("San Francisco").textContent).toContain("Your From station. Choosing it swaps the two.");
    click(option("San Francisco"));
    expect(onChange).toHaveBeenCalledWith("san-francisco");
  });

  it("keeps a station with no trains in its place but never chooses it", () => {
    render();
    click(field());
    const stanford = option("Stanford");
    expect(stanford.getAttribute("aria-disabled")).toBe("true");
    expect(stanford.textContent).toContain("No regular service. Palo Alto is 0.5 mi away.");
    click(stanford);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("moves with the arrows, chooses with Enter and closes with Escape", () => {
    wide = true;
    render();
    click(field());
    key(filter(), "ArrowDown");
    expect(document.getElementById(filter().getAttribute("aria-activedescendant")!)?.textContent).toMatch(/^Stanford/);
    key(filter(), "ArrowDown");
    key(filter(), "Enter");
    expect(onChange).toHaveBeenCalledWith("mountain-view");
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(field());

    onChange.mockClear();
    click(field());
    key(filter(), "End");
    expect(document.getElementById(filter().getAttribute("aria-activedescendant")!)?.textContent).toMatch(/^Gilroy/);
    key(filter(), "PageUp");
    expect(document.getElementById(filter().getAttribute("aria-activedescendant")!)?.textContent).toMatch(/^Capitol/);
    key(filter(), "Escape");
    expect(onChange).not.toHaveBeenCalled();
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(field());
  });

  it("opens with a letter typed on the closed field already in the filter", () => {
    wide = true;
    render();
    key(field(), "m");
    expect(filter().value).toBe("m");
    expect(options()[0]).toMatch(/^Millbrae/);
  });

  it("says once where a run of stations needs a change", () => {
    render({ changeAt });
    click(field());
    const notes = [...host.ownerDocument.body.textContent!.matchAll(/these need a change at San Jose Diridon/g)];
    expect(notes).toHaveLength(1);
    expect(host.ownerDocument.body.textContent).toContain("From San Francisco, these need a change at San Jose Diridon.");
    expect(option("Capitol").textContent).toContain("1 change at San Jose Diridon");
    expect(option("Gilroy").textContent).toContain("1 change");
    expect(option("Tamien").textContent).not.toContain("change");
  });

  it("puts the saved trip above the line only when the pair on screen isn't it", () => {
    render({ value: "mountain-view", other: { id: "millbrae", label: "From" }, saved: { from: "san-francisco", to: "palo-alto" } });
    click(field());
    const groups = () => $$("[role=group]").map((x) => document.getElementById(x.getAttribute("aria-labelledby")!)?.textContent);
    expect(groups()[0]).toBe("Saved trip");
    expect(options().slice(0, 2).map((t) => t!.split("Express")[0])).toEqual(["San Francisco", "Palo Alto"]);
    click(field());
    render({ saved: { from: "san-francisco", to: "palo-alto" } });
    click(field());
    expect(groups()).not.toContain("Saved trip");
  });

  it("asks for the rider's location only after a tap, then lists the nearest stations", async () => {
    const findNear = vi.fn(() => Promise.resolve([{ id: "mountain-view", distance: "0.1 mi" }]));
    render({ findNear });
    click(field());
    expect(findNear).not.toHaveBeenCalled();
    const ask = $$("button").find((b) => b.textContent === "Use my location")!;
    click(ask);
    expect(findNear).toHaveBeenCalledTimes(1);
    expect(ask.textContent).toBe("Finding you…");
    await act(async () => {});
    expect(option("Mountain View").textContent).toContain("0.1 mi");
    expect($("[role=status]")?.textContent).toBe("1 station near you");
  });

  it("says why when the location can't be had", async () => {
    render({ findNear: () => Promise.reject("Location is turned off for this site. Type a station instead.") });
    click(field());
    click($$("button").find((b) => b.textContent === "Use my location")!);
    await act(async () => {});
    expect(host.ownerDocument.body.textContent).toContain("Location is turned off for this site. Type a station instead.");
  });
});
