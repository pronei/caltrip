// @vitest-environment jsdom
// The pick on the Lines diagram (WP31, item 2): what the drawing shows of a pick (the station turned over with its
// name at every size, the chosen line's heavier casing, the ring of a focused row), the station's card (board 2), and
// the view's delegation: a station's mark picks it, a stroke or a line's name chooses the line, the empty drawing and
// Escape let a pick go. One pick at a time is the address's (../selection.test.ts).
import { SYSTEM_NAME } from "@caltrip/data/network";
import { act } from "preact/test-utils";
import { createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaults, isUsual } from "../systems";
import { PICKED_LABEL } from "../pane/labels";
import * as bayModule from "../bay";
import { timetableVehicles } from "../network";
import type { MapVehicle } from "../../map/model";
import { Diagram } from "./Diagram";
import { caltrainVehicles, islandLive, kitOf, linesPickSaid, LinesView, paneOf, PICKED_CARD, share, showAndFocus, STATION_CARD, useShared, withStation, type IslandBay, type IslandLive, type LinesLive, type Shared } from "./lines";
import { diagramModel } from "./server";
import { endsSaid, STATION_LABEL, StationCard, stationFacts } from "./StationCard";

const model = diagramModel();
const render = (node: ReactElement) => new DOMParser().parseFromString(renderToString(node), "text/html").body;

/** The live part, standing in: a station's mark, a stroke, a line's name, a train's mark; and what the view handed it. */
let handed: Record<string, unknown> = {};
vi.mock("./live", () => ({
  loadDiagram: () => Promise.resolve({ stations: [{ id: "bart:millbrae-bart", name: "Millbrae BART" }], lines: [{ id: "bart:yellow", name: "Yellow", color: "#ffff33" }] }),
  attachSizeGesture: () => () => {},
  attachDrag: () => () => {},
  Strip: () => createElement("section", { "data-strip": "" }, createElement("select", { "aria-label": "Line" })),
  LiveDiagram: (p: Record<string, unknown> & { trains?: { onPick(id: string): void } }) => {
    handed = p;
    return createElement(
      "div",
      { "data-diagram": "", "data-size": "lines" },
      createElement("svg", null,
        createElement("g", { "data-station": "bart:millbrae-bart" }, createElement("rect", { "data-hit": "lines" }), createElement("path", { d: "M0 0" })),
        createElement("a", { href: "/map/millbrae/", "data-station": "millbrae" }, createElement("path", { d: "M0 0" })),
        createElement("path", { "data-line": "bart:yellow", d: "M0 0" }),
        createElement("g", { "data-line-name": "bart:red" }, createElement("text", null, "Red")),
        createElement("rect", { "data-empty": "" }),
        createElement("g", { "aria-hidden": "true" }, createElement("text", { "data-name-of": "bart:millbrae-bart" }, "Millbrae")),
      ),
      createElement("button", { "data-train": "bart:1", onClick: (e: Event) => (e.stopPropagation(), p.trains?.onPick("bart:1")) }),
    );
  },
}));

describe("the drawing, with a pick", () => {
  it("turns the picked station's mark over and names it at every size, and draws the chosen line's casing", () => {
    const body = render(<Diagram model={model} size="network" chosen="bart:green" pickedStop="millbrae" ringedStop="bart:12th-st-oakland-city-center-bart" />);
    const mark = body.querySelector('[data-station="millbrae"]')!;
    expect(mark.hasAttribute("data-picked")).toBe(true);
    expect(body.querySelectorAll("[data-station][data-picked]")).toHaveLength(1);
    // Its name carries the mark too, so the CSS shows it at Whole network where it isn't named otherwise.
    const name = body.querySelector('[data-name-of][data-picked]')!;
    expect(name.getAttribute("data-name-of")).toBe(mark.getAttribute("data-station"));
    const chosen = body.querySelectorAll("[data-chosen]");
    expect(chosen.length).toBeGreaterThan(0);
    for (const c of chosen) expect(c.getAttribute("data-chosen")).toBe("bart:green");
    expect(body.querySelector("[data-ring]")?.getAttribute("data-ring")).toBe("bart:12th-st-oakland-city-center-bart");
  });
  it("picks a join by any of its members", () => {
    const join = model.joins.find((j) => j.length > 1 && model.stations[j[0]!]!.system === "caltrain")!;
    const other = model.stations[join[1]!]!.id;
    const body = render(<Diagram model={model} pickedStop={other} />);
    expect(body.querySelector(`[data-station="${model.stations[join[0]!]!.id}"]`)!.hasAttribute("data-picked")).toBe(true);
  });
  it("draws none of it without a pick", () => {
    const body = render(<Diagram model={model} />);
    expect(body.querySelector("[data-picked], [data-chosen], [data-ring]")).toBeNull();
  });
});

describe("a picked station's card", () => {
  const live = (stop: string | null, over: Partial<LinesLive> = {}) => ({
    stop,
    onStop: vi.fn(),
    words: { systemName: SYSTEM_NAME },
    ...over,
  }) as unknown as LinesLive;
  const card = (stop: string) => render(<StationCard model={model} live={live(stop)} kit={kitOf(bayModule)} shared={{ line: null, ring: null, ringStop: null, from: null, stop, said: { text: "", n: 0 }, atCard: null, tab: "line" }} />);

  it("is board 2: Millbrae's name, the systems that stop there, its lines as chips, the change in words, its two links", () => {
    const body = card("millbrae");
    const section = body.querySelector("section")!;
    expect(section.getAttribute("aria-label")).toBe("The station you picked");
    expect(section.querySelector("h3")!.textContent).toBe("Millbrae");
    expect(body.textContent).toContain("Caltrain and BART stop here.");
    const chips = [...body.querySelectorAll('[role="group"] button')];
    expect(chips.map((b) => b.textContent)).toEqual(expect.arrayContaining(["Caltrain", "Red", "Yellow"]));
    expect(chips.map((b) => b.getAttribute("aria-label"))).toContain("Show Millbrae on the BART Red line");
    expect(chips.map((b) => b.getAttribute("aria-label"))).toContain("Show Millbrae on Caltrain");
    // Action chips: they choose a line, they aren't toggles.
    for (const b of chips) expect(b.hasAttribute("aria-pressed")).toBe(false);
    expect([...body.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/map/millbrae/", "/map/millbrae/platforms/"]);
    // Its close mark in the top corner (the owner's review, 2026-12-15): a cross named for a screen reader, no words.
    expect(body.textContent).not.toContain("Let it go");
    const close = body.querySelector("button[data-close]")!;
    expect(close.getAttribute("aria-label")).toBe("Close Millbrae’s card");
    expect(close.textContent).toBe("");
    expect(close.querySelector("svg")).not.toBeNull();
    // No departure time: nothing in it is a clock's.
    expect(body.textContent).not.toMatch(/\d{1,2}:\d{2}/);
  });
  it("another system's station has no Caltrain links, and says what it changes for", () => {
    const alone = model.stations.filter((s) => s.system === "bart" && stationFacts(model, s.id)!.systems.length === 1);
    expect(alone.length).toBeGreaterThan(0);
    for (const st of alone) {
      const body = card(st.id), f = stationFacts(model, st.id)!;
      expect(body.querySelectorAll("a")).toHaveLength(0);
      expect(body.textContent).toContain("BART stops here.");
      if (f.change.length) expect(body.textContent).toContain("Change for ");
      else expect(body.textContent).not.toContain("Change for");
    }
  });
  it("says which of its lines end there", () => {
    const f = stationFacts(model, "millbrae")!;
    expect(f.lines.map((l) => l.system)).toContain("caltrain");
    const red = f.lines.filter((l) => l.system === "bart");
    expect(endsSaid(red, red)).toBe(red.length === 2 ? "Both lines end here." : endsSaid(red, red));
    expect(endsSaid(f.lines, [])).toBe("");
    expect(endsSaid(f.lines, f.lines.slice(1, 2))).toMatch(/^The \w+ line ends here\.$/);
  });
  it("a station the diagram doesn't have can still be let go", () => {
    const body = card("bart:nowhere");
    expect(body.textContent).toContain("isn’t on the diagram");
    expect(body.querySelector("button")!.getAttribute("aria-label")).toBe("Close this station’s card");
  });
});

describe("a train picked on Lines, said with its line (board 29)", () => {
  const lineOf = (id: string) => ({ "bart:green": { name: "Green", color: "" }, "muni:n": { name: "N", color: "" }, "ferry:oa": { name: "Oakland Alameda Water Shuttle", color: "" }, "caltrain": { name: "Caltrain", color: "" } })[id];
  const V = { id: "bart:1", system: "bart", line: "bart:green", destination: "Daly City" };
  const said = (v: Record<string, unknown>) => linesPickSaid({ vehicles: [{ ...V, ...v }] as unknown as LinesLive["vehicles"], words: { lineOf } as unknown as LinesLive["words"] }, String(v.id ?? V.id));
  it("names the line, the kind of vehicle and where it is going", () => {
    expect(said({})).toBe("Following the Green line train to Daly City");
    expect(said({ id: "muni:1", system: "muni", line: "muni:n", destination: undefined })).toBe("Following the N train");
    expect(said({ id: "ferry:1", system: "ferry", line: "ferry:oa", destination: "Alameda" })).toBe("Following the Oakland Alameda Water Shuttle boat to Alameda");
  });
  it("leaves the island's own words for Caltrain's, a line it can't name, and a train it doesn't have", () => {
    expect(said({ id: "150", system: "caltrain", line: "caltrain" })).toBeUndefined();
    expect(said({ line: "bart:unknown" })).toBeUndefined();
    expect(linesPickSaid({ vehicles: null, words: { lineOf } as unknown as LinesLive["words"] }, "bart:1")).toBeUndefined();
  });
});

describe("the view's delegation", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const settle = () => act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 0));
  });
  const live = (over: Partial<IslandLive> = {}): IslandLive => ({
    systems: defaults(), trains: [], picked: { kind: "none" }, pick: null, onPick: vi.fn(), diagramUrl: "/map/diagram.json",
    vehicles: [], clock: () => 0, now: 0, positionsHeard: "answered", sheet: "half", onSheet: vi.fn(), wide: true, reduced: true,
    stations: [], interchanges: {}, corridor: {} as LinesLive["corridor"], words: {} as IslandLive["words"], ...over,
  });
  /** The station picked, as the address says it (the Lines mode holds it, not the island). */
  const stopInAddress = () => new URLSearchParams(location.search).get("stop");
  const show = async (l: IslandLive) => {
    const systems = defaults();
    await act(() => root.render(createElement(LinesView, { diagramUrl: "/map/diagram.json", systems, usual: isUsual(systems), reduced: true, live: l })));
    await settle();
  };
  const click = (sel: string) => act(() => void host.querySelector(sel)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    history.replaceState(null, "", "/map/lines/");
    share({ line: null, ring: null, ringStop: null, from: null, stop: null, atCard: null, tab: "line" });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("restates the picked cards' names", () => {
    expect(PICKED_CARD).toBe(PICKED_LABEL);
    expect(STATION_CARD).toBe(STATION_LABEL);
  });
  it("a station picked on the drawing at peek raises a phone's sheet to half; a wide pane is left as it is", async () => {
    const l = live({ wide: false, sheet: "peek" });
    await show(l);
    await click('g[data-station="bart:millbrae-bart"] path');
    expect(l.onSheet).toHaveBeenCalledWith("half");
    const w = live({ wide: true, sheet: "peek" });
    await show(w);
    await click('g[data-station="bart:millbrae-bart"] path');
    expect(w.onSheet).not.toHaveBeenCalled();
  });
  it("a station picked on the drawing with the pane up brings its card to the top of the pane's list (board 6)", async () => {
    // The pane's list scrolled far down the strip, with the picked station's card at its top.
    const pane = document.createElement("div");
    pane.id = "map-pane";
    const list = document.createElement("div");
    list.style.overflowY = "auto";
    let top = 2400;
    Object.defineProperty(list, "scrollTop", { get: () => top, set: (v: number) => void (top = v), configurable: true });
    list.getBoundingClientRect = () => ({ top: 80, bottom: 900 }) as DOMRect;
    const card = document.createElement("section");
    card.setAttribute("data-station-card", "bart:millbrae-bart");
    card.getBoundingClientRect = () => ({ top: 80 - 2400 + 16 }) as DOMRect;
    list.append(card);
    pane.append(list);
    document.body.append(pane);
    try {
      for (const l of [live({ wide: true, sheet: "half" }), live({ wide: false, sheet: "half" })]) {
        top = 2400;
        await show(l);
        await click('g[data-station="bart:millbrae-bart"] path');
        await act(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(undefined)))));
        // 8px below the list's top, as the island puts the picked card; the sheet isn't moved.
        expect(top).toBe(2400 + (80 - 2400 + 16) - 80 - 8);
        expect(l.onSheet).not.toHaveBeenCalled();
        await click('g[data-station="bart:millbrae-bart"] path');
      }
    } finally {
      pane.remove();
    }
  });
  it("a line's stroke chosen at peek raises the sheet to half at the strip", async () => {
    const l = live({ wide: false, sheet: "peek" });
    await show(l);
    await click('path[data-line="bart:yellow"]');
    expect(l.onSheet).toHaveBeenCalledWith("half");
  });
  it("a station's mark picks it, the address and the polite line say it, and a second press lets it go", async () => {
    await show(live());
    await click('g[data-station="bart:millbrae-bart"] path');
    expect(stopInAddress()).toBe("bart:millbrae-bart");
    expect(handed.pickedStop).toBe("bart:millbrae-bart");
    expect(host.querySelector("[data-stop-said]")!.textContent).toBe("Picked Millbrae BART. Its card is at the top of the panel.");
    await click('g[data-station="bart:millbrae-bart"] path');
    expect(stopInAddress()).toBeNull();
    expect(handed.pickedStop ?? null).toBeNull();
  });
  it("a press on a station's target or on its name picks it, and with a train picked, picks the station", async () => {
    const l = live({ pick: "bart:1" });
    await show(l);
    await click('[data-name-of="bart:millbrae-bart"]');
    expect(stopInAddress()).toBe("bart:millbrae-bart");
    expect(l.onPick).toHaveBeenCalledWith(null);
    await show({ ...l, pick: null });
    await click('g[data-station="bart:millbrae-bart"] rect[data-hit]');
    expect(stopInAddress()).toBeNull();
    await click('[data-name-of="bart:millbrae-bart"]');
    expect(stopInAddress()).toBe("bart:millbrae-bart");
  });
  it("a station picked lets a train go, and a train picked lets the station go: one pick at a time", async () => {
    const l = live({ pick: "bart:1" });
    await show(l);
    await click('g[data-station="bart:millbrae-bart"] path');
    expect(l.onPick).toHaveBeenCalledWith(null);
    expect(stopInAddress()).toBe("bart:millbrae-bart");
    await show({ ...l, pick: null });
    await show({ ...l, pick: "bart:2" });
    expect(stopInAddress()).toBeNull();
    expect(handed.pickedStop ?? null).toBeNull();
  });
  it("a station in the address at load is picked, and let go when the view goes", async () => {
    history.replaceState(null, "", "/map/lines/?stop=bart:millbrae-bart");
    await show(live());
    expect(handed.pickedStop).toBe("bart:millbrae-bart");
    act(() => root.unmount());
    root = createRoot(host);
    expect(stopInAddress()).toBeNull();
  });
  it("a Caltrain stop's link picks the station instead of leaving for its Area", async () => {
    await show(live());
    const e = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(() => void host.querySelector('a[data-station="millbrae"] path')!.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    // The address names a Caltrain stop with its system, as every `?stop=` does (./stop.ts).
    expect(stopInAddress()).toBe("caltrain:millbrae");
    expect(handed.pickedStop).toBe("millbrae");
  });
  it("a stroke or a line's name chooses the line, and the drawing is told", async () => {
    await show(live());
    expect(handed.chosen).toBe("caltrain");
    await click('path[data-line="bart:yellow"]');
    expect(handed.chosen).toBe("bart:yellow");
    await click('[data-line-name="bart:red"] text');
    expect(handed.chosen).toBe("bart:red");
  });
  it("a train's mark goes through its layer: picked, then let go; the empty drawing lets a pick go", async () => {
    const l = live();
    await show(l);
    await click("[data-train]");
    // Not in this view's vehicles, so the island says it in its own words.
    expect(l.onPick).toHaveBeenCalledWith("bart:1", undefined);
    await show({ ...l, pick: "bart:1" });
    await click("[data-train]");
    expect(l.onPick).toHaveBeenLastCalledWith(null, undefined);
    (l.onPick as ReturnType<typeof vi.fn>).mockClear();
    await click("[data-empty]");
    expect(l.onPick).toHaveBeenCalledWith(null, undefined);
  });
  it("a train of a line the view can name is picked with board 29's sentence", async () => {
    const l = live({
      vehicles: [{ id: "bart:1", system: "bart", line: "bart:yellow", destination: "Antioch" }] as unknown as IslandLive["vehicles"],
      lineOf: (id: string) => (id === "bart:yellow" ? { name: "Yellow", color: "" } : undefined),
    });
    await show(l);
    await click("[data-train]");
    expect(l.onPick).toHaveBeenCalledWith("bart:1", "Following the Yellow line train to Antioch");
  });
  it("Escape lets a pick go", async () => {
    history.replaceState(null, "", "/map/lines/?stop=bart:millbrae-bart");
    await show(live());
    expect(handed.pickedStop).toBe("bart:millbrae-bart");
    await act(() => void dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(stopInAddress()).toBeNull();
    expect(handed.pickedStop ?? null).toBeNull();
  });
  it("a train picked on the drawing at peek raises a phone's sheet to half", async () => {
    const l = live({ wide: false, sheet: "peek" });
    await show(l);
    await click("[data-train]");
    expect(l.onSheet).toHaveBeenCalledWith("half");
  });
  it("names a train's line from the model where the island can't (Lines never fetches the network file)", async () => {
    const l = live({ vehicles: [{ id: "bart:1", system: "bart", line: "bart:yellow", destination: "Antioch" }] as unknown as IslandLive["vehicles"] });
    await show(l);
    await click("[data-train]");
    expect(l.onPick).toHaveBeenCalledWith("bart:1", "Following the Yellow line train to Antioch");
  });
  it("a train picked at peek holds the list at its card; picked with the pane wide, or let go, it doesn't", async () => {
    let seen: Shared | null = null;
    const Probe = () => ((seen = useShared()), null);
    const both = (l: IslandLive) => createElement("div", null, createElement(LinesView, { diagramUrl: "/map/diagram.json", systems: defaults(), usual: true, reduced: true, live: l }), createElement(Probe));
    const peek = live({ wide: false, sheet: "peek" });
    await act(() => root.render(both(peek)));
    await settle();
    await click("[data-train]");
    expect(seen!.atCard).toBe("bart:1");
    await act(() => root.render(both({ ...peek, pick: "bart:1", sheet: "half" })));
    await click("[data-train]");
    expect(seen!.atCard).toBeNull();
    await act(() => root.render(both(live({ wide: true }))));
    await settle();
    await click("[data-train]");
    expect(seen!.atCard).toBeNull();
  });
  it("Escape lets a train go, the pick read as the view last drew it", async () => {
    const l = live();
    await show(l);
    await act(() => root.render(createElement(LinesView, { diagramUrl: "/map/diagram.json", systems: defaults(), usual: true, reduced: true, live: { ...l, pick: "bart:1" } })));
    await act(() => void dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(l.onPick).toHaveBeenCalledWith(null, undefined);
  });
});

describe("the island's hand-off", () => {
  const corridor = { measureOf: (t: { fraction: number }) => 1000 + t.fraction * 100 } as unknown as IslandLive["corridor"];
  const trains = [
    { train: 150, between: ["palo-alto", "menlo-park"], fraction: 0.5, direction: "nb", service: "local", provenance: "schedule" },
    { train: 151, between: ["millbrae", "millbrae"], fraction: 0, direction: "sb", service: "express", provenance: "511" },
  ] as unknown as MapVehicle[];
  const bay = (over: Partial<IslandBay> = {}): IslandBay => ({
    systems: defaults(), trains, picked: { kind: "none" }, onPick: vi.fn(), stations: [], interchanges: {}, corridor, now: Date.UTC(2026, 11, 14, 1, 57),
    positionsHeard: "answered", ...over,
  });
  const words = { systemName: SYSTEM_NAME } as IslandLive["words"];
  const shared: Shared = { line: null, ring: null, ringStop: null, from: null, stop: "bart:millbrae-bart", said: { text: "", n: 0 }, atCard: null, tab: "line" };

  it("is the Bay sheet's props with what the island passes after them, in order", () => {
    const clock = () => 1, onSheet = vi.fn();
    const l = islandLive(bay(), "150", "/map/diagram.json", null, clock, "peek", onSheet, false, words);
    expect(l).toMatchObject({ trains, pick: "150", diagramUrl: "/map/diagram.json", vehicles: null, clock, sheet: "peek", onSheet, wide: false, words });
  });
  it("gives Caltrain's trains as ../network.ts › timetableVehicles does, which it restates", () => {
    const at = Date.UTC(2026, 11, 14, 1, 57);
    expect(caltrainVehicles(trains, corridor, at)).toEqual(timetableVehicles(trains, corridor as never, at));
  });
  it("completes it: the station pick, Caltrain's trains with no network view (none until heard), the names from the model", () => {
    const l = islandLive(bay({ stationName: () => undefined }), null, "/map/diagram.json", null, () => 0, "half", vi.fn(), true, words);
    const done = withStation(l, shared, { stations: [{ id: "bart:millbrae-bart", name: "Millbrae BART" }], lines: [{ id: "bart:yellow", name: "Yellow", color: "#ffff33" }] } as never);
    expect(done.stop).toBe("bart:millbrae-bart");
    expect(done.heard).toBe("answered");
    expect(done.caltrain).toBe(trains);
    expect(done.vehicles?.map((v) => v.id)).toEqual(["150", "151"]);
    expect(done.words.stationName("bart:millbrae-bart")).toBe("Millbrae BART");
    expect(done.words.lineOf("bart:yellow")?.name).toBe("Yellow");
    expect(done.words.systemName).toBe(SYSTEM_NAME);
    const waiting = withStation({ ...l, positionsHeard: "waiting" }, shared);
    expect(waiting.vehicles).toBeNull();
    expect(waiting.heard).toBe("waiting");
    const view = [{ id: "bart:1" }] as unknown as IslandLive["vehicles"];
    expect(withStation({ ...l, vehicles: view }, shared).vehicles).toBe(view);
  });
  it("holds no station from the render a train is picked in, before the store has let it go", () => {
    const l = islandLive(bay(), "bart:1", "/map/diagram.json", null, () => 0, "half", vi.fn(), true, words);
    expect(shared.stop).toBe("bart:millbrae-bart");
    expect(withStation(l, shared).stop).toBeNull();
    expect(withStation({ ...l, pick: null }, shared).stop).toBe("bart:millbrae-bart");
  });
});

// The owner's review, 2026-12-15: two tabs in the Lines pane, under the pick's card. "Line" (the strip) is shown
// first; "On the map" holds the Bay pane's On the map. A line chosen on the drawing, or a train picked, shows "Line".
describe("the pane's tabs", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let tab: Shared["tab"] | undefined;
  function Peek() {
    tab = useShared().tab;
    return null;
  }
  const settle = () => act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 0));
  });
  const live = (over: Partial<IslandLive> = {}): IslandLive => ({
    systems: defaults(), trains: [], picked: { kind: "none" }, pick: null, onPick: vi.fn(), diagramUrl: "/map/diagram.json",
    vehicles: [], clock: () => 0, now: 0, positionsHeard: "answered", sheet: "half", onSheet: vi.fn(), wide: true, reduced: true,
    stations: [], interchanges: {}, corridor: {} as LinesLive["corridor"], words: {} as IslandLive["words"], ...over,
  });
  const onTheMap = createElement("section", { "data-on-the-map": "" }, createElement("h3", { id: "bay-systems", tabIndex: -1 }, "On the map"), createElement("button", { type: "button" }, "A switch"));
  const show = async (l: IslandLive) => {
    await act(() => root.render(createElement("div", null, createElement(Peek), paneOf(l)("strip", onTheMap))));
    await settle();
  };
  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const panel = (id: "line" | "map") => host.querySelector<HTMLElement>(`[data-tab-panel="${id}"]`)!;
  const key = (k: string) => act(() => void host.querySelector("[role=tablist]")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    share({ line: null, ring: null, ringStop: null, from: null, stop: null, atCard: null, tab: "line" });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("is a tablist of Line then On the map, Line shown first, each panel named and controlled by its tab", async () => {
    await show(live());
    expect(host.querySelector("[role=tablist]")!.getAttribute("aria-label")).toBe("Lines panel");
    expect(tabs().map((t) => [t.textContent, t.getAttribute("aria-selected"), t.tabIndex])).toEqual([["Line", "true", 0], ["On the map", "false", -1]]);
    for (const [i, id] of (["line", "map"] as const).entries()) {
      expect(tabs()[i].getAttribute("aria-controls")).toBe(panel(id).id);
      expect(panel(id).getAttribute("role")).toBe("tabpanel");
    }
    expect([panel("line").getAttribute("aria-label"), panel("map").getAttribute("aria-label")]).toEqual(["Line", "On the map"]);
    expect([panel("line").hidden, panel("map").hidden]).toEqual([false, true]);
    // The hidden panel is still drawn, so its cards keep their state; nothing in it is reached while it is hidden.
    expect(panel("map").querySelector("[data-on-the-map]")).not.toBeNull();
  });

  it("a press or the arrow keys show the other panel, and only one is shown; the choice isn't stored", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    await show(live());
    await act(() => tabs()[1].click());
    expect([panel("line").hidden, panel("map").hidden]).toEqual([true, false]);
    expect(tab).toBe("map");
    await key("ArrowLeft");
    expect([panel("line").hidden, panel("map").hidden]).toEqual([false, true]);
    expect(document.activeElement).toBe(tabs()[0]);
    await key("End");
    expect(tab).toBe("map");
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });

  it("the Systems button's ct-show, sent from On the map's heading, shows its panel at once, before focus moves", async () => {
    await show(live());
    host.querySelector<HTMLElement>("#bay-systems")!.dispatchEvent(new Event("ct-show", { bubbles: true }));
    // Synchronously: the island focuses the heading on its next line.
    expect([panel("line").hidden, panel("map").hidden]).toEqual([true, false]);
    await settle();
    expect(tab).toBe("map");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
  });

  it("letting a pick go with On the map shown shows Line before focus returns to its row, so focus never drops to the page", async () => {
    await show(live());
    await act(() => tabs()[1].click());
    expect(panel("line").hidden).toBe(true);
    const row = document.createElement("button");
    panel("line").append(row);
    showAndFocus(row);
    // Synchronously: a hidden panel can't take focus.
    expect([panel("line").hidden, panel("map").hidden]).toEqual([false, true]);
    expect(document.activeElement).toBe(row);
    await settle();
    expect(tab).toBe("line");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    row.remove();
  });

  it("the tab isn't kept from one visit to the next: leaving Lines puts it back on Line", async () => {
    await act(() => root.render(createElement("div", null, createElement(Peek), createElement(LinesView, { diagramUrl: "/map/diagram.json", systems: defaults(), usual: true, reduced: true, live: live() }))));
    await settle();
    await act(() => share({ tab: "map" }));
    expect(tab).toBe("map");
    await act(() => root.render(createElement("div", null, createElement(Peek))));
    expect(tab).toBe("line");
  });

  it("a train picked, from anywhere, shows Line", async () => {
    await show(live());
    await act(() => tabs()[1].click());
    expect(tab).toBe("map");
    await show(live({ pick: "bart:1" }));
    expect(tab).toBe("line");
    expect(panel("line").hidden).toBe(false);
  });

  it("a line chosen on the drawing, or a train picked there, shows Line", async () => {
    const l = live();
    await act(() => root.render(createElement("div", null, createElement(Peek), createElement(LinesView, { diagramUrl: "/map/diagram.json", systems: defaults(), usual: true, reduced: true, live: l }))));
    await settle();
    const click = (sel: string) => act(() => void host.querySelector(sel)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await act(() => share({ tab: "map" }));
    await click('path[data-line="bart:yellow"]');
    expect(tab).toBe("line");
    await act(() => share({ tab: "map" }));
    await click("[data-train]");
    expect(tab).toBe("line");
  });
});
