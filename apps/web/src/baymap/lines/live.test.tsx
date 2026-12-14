// @vitest-environment jsdom
// The Lines view's lazy part: the systems switched on decide what is drawn, through the one renderer.
import { SYSTEMS, type SystemId } from "@caltrip/data/network";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaults, type SystemsOn } from "../systems";
import { drawnFor, LiveDiagram } from "./live";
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
});
