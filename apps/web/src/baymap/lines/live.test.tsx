// @vitest-environment jsdom
// The Lines view's lazy part: the systems switched on decide what is drawn, through the one renderer.
import { SYSTEMS, type SystemId } from "@caltrip/data/network";
import { renderToString } from "react-dom/server";
import { DUR } from "@caltrip/ui";
import { describe, expect, it, vi } from "vitest";
import { defaults, type SystemsOn } from "../systems";
import { DOORS_MS, drawnFor, LiveDiagram } from "./live";
import { defaultDrawn } from "./model";
import { diagramModel } from "./server";

const model = diagramModel();
const only = (...ids: SystemId[]) => Object.fromEntries(SYSTEMS.map((id) => [id, ids.includes(id)])) as SystemsOn;
const render = (systems: SystemsOn) => new DOMParser().parseFromString(renderToString(<LiveDiagram model={model} systems={systems} size="lines" />), "text/html").body;
const renderOff = (systems: SystemsOn, off: string[]) => new DOMParser().parseFromString(renderToString(<LiveDiagram model={model} systems={systems} off={new Set(off)} size="lines" />), "text/html").body;

describe("drawnFor", () => {
  it("is the server's drawing for the usual four", () => {
    expect(drawnFor(model, defaults())).toEqual(defaultDrawn(model));
  });
  it("is every line of each system on, and none of the others'", () => {
    for (const id of SYSTEMS) {
      const drawn = drawnFor(model, only(id));
      expect(drawn.size, id).toBeGreaterThan(0);
      expect([...drawn].every((l) => model.lines.find((x) => x.id === l)!.system === id), id).toBe(true);
    }
  });
});

describe("LiveDiagram", () => {
  it("with BART off draws none of BART, and Millbrae is a Caltrain stop alone", () => {
    const body = render({ ...defaults(), bart: false });
    expect(body.querySelectorAll('path[data-system="bart"]')).toHaveLength(0);
    const millbrae = body.querySelector('[data-station="millbrae"]')!;
    expect(millbrae.getAttribute("data-system")).toBe("caltrain");
    expect(millbrae.hasAttribute("data-join")).toBe(false);
  });
  it("a line switched off on its own loses its stroke, its name, its end chips and a stop only it serves (WP32)", () => {
    expect(drawnFor(model, defaults(), new Set(["bart:grey"])).has("bart:grey")).toBe(false);
    const all = render(defaults()), body = renderOff(defaults(), ["bart:grey"]);
    expect(all.querySelector('path[data-line="bart:grey"]')).not.toBeNull();
    expect(body.querySelector('path[data-line="bart:grey"]')).toBeNull();
    expect(body.querySelector('[data-line-name="bart:grey"], [data-end="bart:grey"]')).toBeNull();
    // Oak is on the Grey line alone; Coliseum, on others too, keeps its mark.
    expect(all.querySelector('[data-station="bart:oak"]')).not.toBeNull();
    expect(body.querySelector('[data-station="bart:oak"]')).toBeNull();
    expect(body.querySelector('[data-station="bart:oakland-coliseum-bart"], [data-join~="bart:oakland-coliseum-bart"]')).not.toBeNull();
    // The other BART lines are all still drawn.
    expect(body.querySelectorAll('path[data-system="bart"]').length).toBeGreaterThan(0);
  });
  it("a join left with one system's lines becomes that system's stop: Millbrae with BART's lines there off", () => {
    const millbraeBart = model.stations.findIndex((s) => s.system === "bart" && /Millbrae/.test(s.name));
    const there = model.lines.filter((l) => l.system === "bart" && l.stops.some((s) => s.station === millbraeBart)).map((l) => l.id);
    expect(there.length).toBeGreaterThan(0);
    const millbrae = renderOff(defaults(), there).querySelector('[data-station="millbrae"]')!;
    expect(millbrae.getAttribute("data-system")).toBe("caltrain");
    expect(millbrae.hasAttribute("data-join")).toBe(false);
  });
  it("with the usual four, Millbrae is one mark across Caltrain and BART", () => {
    const millbrae = render(defaults()).querySelector('[data-station="millbrae"]')!;
    expect(millbrae.getAttribute("data-join")?.split(" ")).toContain("millbrae");
    expect(millbrae.getAttribute("data-join")!.split(" ")).toHaveLength(2);
  });
  it("a line switched off keeps its runs for one Depart (Doors' length), then is dropped; under reduced motion it goes at once", async () => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("preact/test-utils");
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const show = (off: string[], reduced = false) => act(() => root.render(<LiveDiagram model={model} systems={defaults()} off={new Set(off)} size="lines" reduced={reduced} />));
    show([]);
    expect(host.querySelector("[data-leaving]")).toBeNull();
    show(["bart:grey"]);
    // The new drawing at once (its own stroke gone), and Grey's runs over it, leaving.
    expect(host.querySelector('path[data-line="bart:grey"]')).toBeNull();
    const leaving = host.querySelectorAll('[data-leaving="bart:grey"] path');
    expect(leaving.length).toBeGreaterThan(0);
    expect([...host.querySelectorAll("[data-leaving]")].every((g) => g.getAttribute("data-leaving") === "bart:grey")).toBe(true);
    // Painted whole first; two frames on, going (the CSS fades and thins them from there).
    expect(host.querySelector("[data-departing]")!.hasAttribute("data-going")).toBe(false);
    act(() => void vi.advanceTimersToNextFrame());
    act(() => void vi.advanceTimersToNextFrame());
    expect(host.querySelector("[data-departing]")!.hasAttribute("data-going")).toBe(true);
    // Doors' length, as the kit's motion values have it (live.tsx restates it).
    expect(DOORS_MS).toBe(DUR.doors);
    act(() => void vi.advanceTimersByTime(DOORS_MS - 1));
    expect(host.querySelector("[data-leaving]")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(host.querySelector("[data-leaving]")).toBeNull();
    // Back on: nothing leaves. Off again under reduced motion: gone at once.
    show([]);
    expect(host.querySelector("[data-leaving]")).toBeNull();
    show(["bart:grey"], true);
    expect(host.querySelector("[data-leaving]")).toBeNull();
    expect(host.querySelector('path[data-line="bart:grey"]')).toBeNull();
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });
});
