// @vitest-environment jsdom
// The Lines view (WP30, items 4 and 5): one scrolling region, three sizes stepped by Zoom in and out or + and -, the
// end buttons that say why they do nothing, a polite line for each size, and the live drawing only when the page's
// own can't be shown. jsdom has no layout and no Web Animations, so a step's Glide ends at once here; the browser
// tests (e2e/map-lines.spec.ts) hold where the drawing lands.
import { DUR } from "@caltrip/ui";
import { act } from "preact/test-utils";
import { createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaults, isUsual, type SystemsOn } from "../systems";
import { BAY_TITLE } from "../pane/labels";
import { TIMETABLE_FAILED } from "../sheets";
import { cssMs, END_SAID, GLANCE_FAILED, GLANCE_TITLE, LinesGlance, LinesView, REGION_NAME, SCALE, SIZES, sizeSaid, type LinesViewProps } from "./lines";
import * as model from "./model";

const loadDiagram = vi.fn();
vi.mock("./live", () => ({
  loadDiagram: (url: string) => loadDiagram(url),
  // As live.tsx's does, a system's stops are drawn anew when it is switched back on: a link for each system on.
  LiveDiagram: ({ size, systems }: { size: string; systems: SystemsOn }) =>
    createElement(
      "div",
      { "data-diagram": "", "data-size": size, "data-live": "" },
      ...Object.entries(systems).filter(([, on]) => on).map(([id]) => createElement("a", { key: id, href: `/map/${id}/`, "data-station": id })),
    ),
}));

/** A stand-in for the page's drawing: the root the view sizes, and San Francisco's Caltrain link. */
const drawing = () => (
  <div data-diagram="" data-size="lines">
    <svg>
      <a href="/map/san-francisco/" data-station="san-francisco"><path d="M0 0h1" /></a>
      <a href="/map/22nd-street/" data-station="22nd-street"><path d="M0 8h1" /></a>
    </svg>
  </div>
);
const props = (over: Partial<LinesViewProps> = {}): LinesViewProps => {
  const systems = over.systems ?? defaults();
  return { diagramUrl: "/map/diagram.json", systems, usual: isUsual(systems), reduced: true, ...over };
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const show = (p: LinesViewProps, children: ReactNode = drawing()) => act(() => root.render(createElement(LinesView, p, children)));
const $ = <T extends Element = HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === name)!;
const said = () => $("[data-size-said]").textContent;
const sizeNow = () => $("[data-diagram]").getAttribute("data-size");
const description = (b: Element) => (b.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(" ");
/** The dynamic import and the fetch, settled. */
const settle = () => act(async () => {
  for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 0));
});
const press = (name: string) => act(() => button(name).click());
const key = (k: string, o: KeyboardEventInit = {}) => act(() => void $("[data-lines-region]").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o })));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  loadDiagram.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("the sizes", () => {
  it("are the model's, in the same order and at the same scales", () => {
    expect(SIZES).toEqual(model.SIZES);
    expect(SCALE).toEqual(model.SCALE);
  });
  it("are said as board 29 words them", () => {
    expect(SIZES.map(sizeSaid)).toEqual(["Whole network, size 1 of 3.", "Lines, size 2 of 3.", "Every stop, size 3 of 3."]);
  });
  it("time their steps by the tokens in either unit: the build's CSS has them in seconds", () => {
    expect(cssMs(".18s", 0)).toBe(180);
    expect(cssMs("0.32s", 0)).toBe(320);
    expect(cssMs(" 180ms", 0)).toBe(180);
    expect(cssMs("320", 0)).toBe(320);
    expect(cssMs("", 180)).toBe(180);
    expect(cssMs("none", 320)).toBe(320);
  });
});

describe("the stand-in glance", () => {
  const html = (clock: number | null, failed: boolean) => renderToString(createElement(LinesGlance, { clock, failed }));
  it("says the Bay pane's own words", () => {
    expect(GLANCE_TITLE).toBe(BAY_TITLE);
    expect(GLANCE_FAILED).toBe(TIMETABLE_FAILED);
  });
  it("holds no link in any state, since the sheet's glance is a button", () => {
    for (const [clock, failed] of [[null, false], [null, true], [1, false], [1, true]] as const) {
      const body = new DOMParser().parseFromString(html(clock, failed), "text/html").body;
      expect(body.querySelector("a, button, input, select, [tabindex]"), `${clock} ${failed}`).toBeNull();
      expect(body.textContent).toContain(BAY_TITLE);
    }
  });
  it("says it is loading with script, what needs script without it, that it failed, and nothing once the timetable is here", () => {
    const body = (clock: number | null, failed: boolean) => new DOMParser().parseFromString(html(clock, failed), "text/html").body;
    expect(body(null, false).querySelector(".ct-js-only")?.textContent).toBe("Loading the timetable…");
    expect(body(null, false).querySelector(".ct-nojs-only")?.textContent).toBe("Train positions need script");
    expect(body(null, true).textContent).toBe(`${BAY_TITLE} ${TIMETABLE_FAILED}`);
    expect(body(1, false).textContent).toBe(`${BAY_TITLE}  `);
  });
});

describe("the region, on the server", () => {
  it("is one named tab stop around the page's drawing, at Lines, with both steps live", () => {
    const body = new DOMParser().parseFromString(renderToString(createElement(LinesView, props(), drawing())), "text/html").body;
    const region = body.querySelector("[data-lines-region]")!;
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(region.getAttribute("aria-label")).toBe(REGION_NAME);
    expect(region.querySelector("[data-diagram]")!.getAttribute("data-size")).toBe("lines");
    // Without script nothing else reaches a Caltrain stop: its link stays in the tab order.
    expect(region.querySelector("a[data-station]")!.hasAttribute("tabindex")).toBe(false);
    const nav = body.querySelector('nav[aria-label="Diagram size"]')!;
    expect([...nav.querySelectorAll("button")].map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-disabled")])).toEqual([["Zoom in", null], ["Zoom out", null]]);
  });
});

describe("in the browser", () => {
  it("takes the Caltrain stops' links out of the tab order once script runs", () => {
    show(props());
    for (const a of host.querySelectorAll("a[data-station]")) expect(a.getAttribute("tabindex")).toBe("-1");
  });

  it("steps Lines, Whole network and back to Every stop, says each size, and says why a step at an end does nothing", () => {
    show(props());
    expect(sizeNow()).toBe("lines");
    press("Zoom out");
    expect(sizeNow()).toBe("network");
    expect(said()).toBe("Whole network, size 1 of 3.");
    expect(button("Zoom out").getAttribute("aria-disabled")).toBe("true");
    expect(description(button("Zoom out"))).toBe("This is the whole network. There is no smaller size.");
    expect(button("Zoom in").hasAttribute("aria-disabled")).toBe(false);
    // At the end: nothing changes, and the polite line gives the reason.
    press("Zoom out");
    expect(sizeNow()).toBe("network");
    expect(said()).toBe(END_SAID[-1]);
    press("Zoom in");
    press("Zoom in");
    expect(sizeNow()).toBe("stops");
    expect(said()).toBe("Every stop, size 3 of 3.");
    expect(button("Zoom in").getAttribute("aria-disabled")).toBe("true");
    expect(description(button("Zoom in"))).toBe("This is every stop. There is no larger size.");
    press("Zoom in");
    expect(said()).toBe(END_SAID[1]);
  });

  it("+ and − step the size from the region; with ctrl or ⌘ they are the browser's", () => {
    show(props());
    key("+");
    expect(sizeNow()).toBe("stops");
    key("-");
    key("-");
    expect(sizeNow()).toBe("network");
    key("=");
    expect(sizeNow()).toBe("lines");
    key("+", { ctrlKey: true });
    key("+", { metaKey: true });
    expect(sizeNow()).toBe("lines");
  });

  it("with motion: names that leave Depart first, the size Glides, names that appear Arrive, and a press meanwhile follows", () => {
    vi.useFakeTimers();
    show(props({ reduced: false }));
    const region = $("[data-lines-region]");
    press("Zoom out");
    // The names Whole network doesn't show fade first (Roll's length); the drawing is still at Lines.
    expect(region.dataset.hold).toBe("network");
    expect(sizeNow()).toBe("lines");
    press("Zoom in");
    act(() => void vi.advanceTimersByTime(DUR.roll));
    // Now at Whole network, Gliding from Lines' scale; the names Lines didn't show wait for it to land.
    expect(sizeNow()).toBe("network");
    expect(region.dataset.hold).toBe("lines");
    expect(region.hasAttribute("data-glide")).toBe(true);
    expect(said()).toBe("Whole network, size 1 of 3.");
    // Landed: the held names Arrive, and the press made meanwhile runs, from its own Depart.
    act(() => void vi.advanceTimersByTime(DUR.stop));
    expect(region.hasAttribute("data-glide")).toBe(false);
    expect(region.dataset.hold).toBe("lines");
    expect(sizeNow()).toBe("network");
    act(() => void vi.advanceTimersByTime(DUR.roll));
    expect(sizeNow()).toBe("lines");
    expect(region.dataset.hold).toBe("network");
    act(() => void vi.advanceTimersByTime(DUR.stop));
    expect(region.dataset.hold).toBeUndefined();
    expect(said()).toBe("Lines, size 2 of 3.");
  });

  it("under reduced motion, the size swaps at once", () => {
    show(props({ reduced: true }));
    press("Zoom in");
    expect(sizeNow()).toBe("stops");
    expect($("[data-lines-region]").dataset.hold).toBeUndefined();
  });
});

describe("the live drawing", () => {
  const off = (...ids: (keyof SystemsOn)[]): SystemsOn => ({ ...defaults(), ...Object.fromEntries(ids.map((id) => [id, false])) });

  it("isn't fetched while the page's own drawing shows what is switched on", async () => {
    show(props());
    await settle();
    expect(loadDiagram).not.toHaveBeenCalled();
    expect(host.querySelector("[data-live]")).toBeNull();
  });

  it("replaces the page's drawing once other systems are on, at the size the view has", async () => {
    loadDiagram.mockResolvedValue({ lines: [] });
    show(props());
    press("Zoom out");
    show(props({ systems: off("bart") }));
    await settle();
    expect(loadDiagram).toHaveBeenCalledWith("/map/diagram.json");
    expect(host.querySelectorAll("[data-diagram]")).toHaveLength(1);
    expect($("[data-diagram]").hasAttribute("data-live")).toBe(true);
    expect(sizeNow()).toBe("network");
  });

  it("keeps every Caltrain stop's link out of the tab order when a system is switched off and on again", async () => {
    loadDiagram.mockResolvedValue({ lines: [] });
    show(props());
    show(props({ systems: off("bart") }));
    await settle();
    show(props({ systems: off("bart", "caltrain") }));
    show(props({ systems: off("bart") }));
    const links = [...host.querySelectorAll("a[data-station]")];
    expect(links.map((a) => a.getAttribute("data-station"))).toContain("caltrain");
    for (const a of links) expect(a.getAttribute("tabindex"), a.getAttribute("data-station")!).toBe("-1");
  });

  it("is drawn where the page has no drawing (Lines reached from another view), with the kit's Skeleton until then", async () => {
    let arrive: (m: unknown) => void = () => {};
    loadDiagram.mockReturnValue(new Promise((ok) => (arrive = ok)));
    show(props(), null);
    await settle();
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    arrive({ lines: [] });
    await settle();
    expect($("[data-diagram]").hasAttribute("data-live")).toBe(true);
  });

  it("that can't load says so, with Lines' own page, where the page has none", async () => {
    loadDiagram.mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    show(props(), null);
    await settle();
    expect($('[role="status"]').textContent).toContain("The diagram couldn't load here.");
    expect($("a[data-load]").getAttribute("href")).toBe("/map/lines/");
  });
});
