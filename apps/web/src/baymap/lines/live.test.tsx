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
  it("with the usual four, Millbrae is one mark across Caltrain and BART", () => {
    const millbrae = render(defaults()).querySelector('[data-station="millbrae"]')!;
    expect(millbrae.getAttribute("data-join")?.split(" ")).toContain("millbrae");
    expect(millbrae.getAttribute("data-join")!.split(" ")).toHaveLength(2);
  });
});
