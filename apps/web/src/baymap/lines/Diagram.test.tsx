// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SYSTEMS } from "@caltrip/data/network";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { shortcutPath } from "../camera";
import { swatchColor as mapSwatch } from "../network";
import { areaPath, Diagram, swatchColor } from "./Diagram";
import { buildMarks } from "./marks";
import { defaultDrawn, SCALE, SIZES } from "./model";
import { placeNames } from "./names";
import { diagramModel } from "./server";

const render = (node: ReactElement) => new DOMParser().parseFromString(renderToString(node), "text/html").body;
const HERE = resolve(process.cwd(), "src/baymap/lines");

describe("Diagram markup contract", () => {
  const model = diagramModel();
  const def = defaultDrawn(model);
  const all = new Set(model.lines.map((l) => l.id));

  it.each(SIZES)("renders the single SVG root and required data attributes at %s size", (size) => {
    const body = render(
      <Diagram model={model} size={size}>
        <div data-trains="" />
      </Diagram>,
    );
    const root = body.querySelector("[data-diagram]")!;
    expect(root).not.toBeNull();
    expect(root.getAttribute("data-size")).toBe(size);
    expect(root.hasAttribute("data-solo")).toBe(false);

    const svg = root.querySelector("svg")!;
    expect(svg).not.toBeNull();
    expect(svg.getAttribute("viewBox")).toBe("0 0 1360 1440");
    // A group, not an image, so the Caltrain links inside it stay reachable (an image's children are presentational).
    expect(svg.getAttribute("role")).toBe("group");
    expect(svg.getAttribute("aria-label")).toBe("Diagram of Bay Area rail lines and ferries");
    // Everything but the Caltrain links is hidden from assistive technology: water, strokes, ties, every word and chip,
    // and every other stop's mark.
    const hidden = (el: Element) => el.closest('[aria-hidden="true"]') !== null;
    for (const el of svg.querySelectorAll("[data-water], path[data-line], [data-trunk], [data-tie], text, [data-end], [data-count]")) {
      expect(hidden(el), el.outerHTML.slice(0, 80)).toBe(true);
    }
    for (const el of svg.querySelectorAll("[data-station]")) {
      expect(el.tagName.toLowerCase() === "a" ? !hidden(el) : hidden(el), el.getAttribute("data-station")!).toBe(true);
    }
    expect(svg.querySelectorAll("a").length).toBe(30);

    // Children sit directly after the SVG inside the same root box.
    expect(root.children[0]?.tagName.toLowerCase()).toBe("svg");
    expect(root.children[1]?.hasAttribute("data-trains")).toBe(true);

    // Required contract hooks inside the SVG.
    expect(svg.querySelector("[data-water]")).not.toBeNull();
    expect(svg.querySelectorAll("path[data-line][data-system]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("path[data-line][data-in-trunk]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-trunk]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-line-name]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-end]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-station][data-system]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-join]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-tick]").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll('[data-name-of][data-from="network"]').length).toBeGreaterThan(0);
    expect(svg.querySelectorAll('[data-name-of][data-from="lines"]').length).toBeGreaterThan(0);
    expect(svg.querySelectorAll('[data-name-of][data-from="stops"]').length).toBeGreaterThan(0);
    expect(svg.querySelectorAll("[data-tie]").length).toBe(2); // 22nd St & Bayshore with default 4 systems
    expect(svg.querySelectorAll("[data-count]").length).toBeGreaterThan(0);
  });

  it("renders every Caltrain stop as an accessible link to its Area", () => {
    const body = render(<Diagram model={model} />);
    const caltrainStops = model.stations.filter((st) => st.system === "caltrain");
    expect(caltrainStops).toHaveLength(30);
    for (const st of caltrainStops) {
      const link = body.querySelector(`a[data-station="${st.id}"]`);
      expect(link, `Caltrain stop ${st.id} must be an <a>`).not.toBeNull();
      expect(link!.getAttribute("href")).toBe(shortcutPath("area", st.id));
      expect(link!.getAttribute("aria-label")).toBe(st.name);
    }
  });

  it.each([
    ["the usual four", def],
    ["all six", all],
  ] as const)("with %s on, tabs through the Caltrain links in the line's order, San Francisco first", (_label, drawn) => {
    const body = render(<Diagram model={model} drawn={drawn} />);
    const caltrain = model.lines.find((l) => l.id === "caltrain")!;
    const order = caltrain.stops.map((sp) => model.stations[sp.station]!.id);
    expect(order[0]).toBe("san-francisco");
    expect([...body.querySelectorAll("a[data-station]")].map((a) => a.getAttribute("data-station"))).toEqual(order);
  });

  it.each([
    ["the usual four", def],
    ["all six", all],
  ] as const)("with %s on, each link's target is at least 44px across at every size and holds its own mark and no other Caltrain stop", (_label, drawn) => {
    const body = render(<Diagram model={model} drawn={drawn} />);
    const marks = buildMarks(model, drawn, placeNames(model, drawn));
    const caltrainMarks = marks.filter((mk) => mk.caltrainId);
    expect(caltrainMarks).toHaveLength(30);
    for (const mk of caltrainMarks) {
      const link = body.querySelector(`a[data-station="${mk.caltrainId}"]`)!;
      for (const size of SIZES) {
        const rect = link.querySelector(`rect[data-hit="${size}"]`)!;
        expect(rect, `${mk.caltrainId} ${size}`).not.toBeNull();
        const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => Number(rect.getAttribute(k)));
        const holds = (p: readonly [number, number]) => p[0] >= x! - 1e-6 && p[0] <= x! + w! + 1e-6 && p[1] >= y! - 1e-6 && p[1] <= y! + h! + 1e-6;
        // At least 44 screen px across (more where a joined mark is wider); along the line it stops halfway to the
        // next Caltrain stop, so at most 44.
        expect(w! * SCALE[size], `${mk.caltrainId} ${size} width`).toBeGreaterThanOrEqual(44 - 1e-6);
        expect(h! * SCALE[size], `${mk.caltrainId} ${size} height`).toBeLessThanOrEqual(44 + 1e-6);
        expect(holds(mk.lane.a) && holds(mk.lane.b), `${mk.caltrainId} ${size} holds its mark`).toBe(true);
        for (const other of caltrainMarks) {
          if (other === mk) continue;
          expect(holds([other.lane.cx, other.lane.cy]), `${mk.caltrainId} ${size} holds ${other.caltrainId}`).toBe(false);
        }
      }
    }
  });

  it.each([
    ["the usual four", def],
    ["all six", all],
  ] as const)("with %s on, every other station's mark holds a target at every size: 44px each way unless another mark is nearer, and holding no other mark", (_label, drawn) => {
    const body = render(<Diagram model={model} drawn={drawn} />);
    const marks = buildMarks(model, drawn, placeNames(model, drawn));
    const shape = (mk: (typeof marks)[number], size: (typeof SIZES)[number]) => (size === "network" && mk.inBundle ? mk.trunk : mk.lane);
    const others = marks.filter((mk) => !mk.caltrainId);
    expect(others.length).toBeGreaterThan(100);
    let full = 0;
    for (const mk of others) {
      const g = body.querySelector(`g[data-station="${mk.primaryId}"]`)!;
      for (const size of SIZES) {
        const rect = g.querySelector(`rect[data-hit="${size}"]`)!;
        expect(rect, `${mk.key} ${size}`).not.toBeNull();
        const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => Number(rect.getAttribute(k))) as [number, number, number, number];
        const holds = (p: readonly [number, number]) => p[0] >= x - 0.06 && p[0] <= x + w + 0.06 && p[1] >= y - 0.06 && p[1] <= y + h + 0.06;
        const here = shape(mk, size);
        expect(holds(here.a) && holds(here.b), `${mk.key} ${size} holds its own mark`).toBe(true);
        const half = 22 / SCALE[size];
        let near = false;
        for (const o of marks) {
          if (o === mk) continue;
          const c = shape(o, size);
          // Its middle is outside the target (fmt rounds to 0.1, so a middle on the cut is let by).
          const inside = c.cx > x + 0.06 && c.cx < x + w - 0.06 && c.cy > y + 0.06 && c.cy < y + h - 0.06;
          expect(inside, `${mk.key} ${size} holds ${o.key}`).toBe(false);
          if (Math.abs(c.cx - here.cx) <= half + Math.abs(here.a[0] - here.b[0]) && Math.abs(c.cy - here.cy) <= half + Math.abs(here.a[1] - here.b[1])) near = true;
        }
        if (!near) {
          expect(w * SCALE[size], `${mk.key} ${size} width`).toBeGreaterThanOrEqual(44 - 0.2 * SCALE[size]);
          expect(h * SCALE[size], `${mk.key} ${size} height`).toBeGreaterThanOrEqual(44 - 0.2 * SCALE[size]);
          full++;
        }
      }
    }
    // Most marks are clear of their neighbours by a target's width at some size.
    expect(full).toBeGreaterThan(others.length);
  });

  it("names every drawn line at least once, by a line name or an end chip, in default 4-system, all 6-system, solo, and single-line subsets", () => {
    const subsets: [string, ReadonlySet<string>][] = [
      ["default 4 systems", def],
      ["all 6 systems", all],
      ...SYSTEMS.map((sys): [string, ReadonlySet<string>] => [
        `solo ${sys}`,
        new Set(model.lines.filter((l) => l.system === sys).map((l) => l.id)),
      ]),
      ["single bundled line bart:red", new Set(["bart:red"])],
    ];
    for (const [label, drawn] of subsets) {
      const body = render(<Diagram model={model} drawn={drawn} />);
      for (const lineId of drawn) {
        const el = body.querySelector(`[data-line-name="${lineId}"], [data-end="${lineId}"]`);
        expect(el, `${label}: missing [data-line-name="${lineId}"]`).not.toBeNull();
      }
    }
  });

  it("sets data-solo when every drawn line belongs to one system and omits it otherwise", () => {
    for (const sys of SYSTEMS) {
      const only = new Set(model.lines.filter((l) => l.system === sys).map((l) => l.id));
      const root = render(<Diagram model={model} drawn={only} size="network" />).querySelector("[data-diagram]")!;
      expect(root.getAttribute("data-solo")).toBe(sys);
    }
    const two = new Set(["caltrain", "bart:blue"]);
    expect(render(<Diagram model={model} drawn={two} />).querySelector("[data-diagram]")!.hasAttribute("data-solo")).toBe(false);
  });
});

describe("everything follows drawn", () => {
  const model = diagramModel();
  const def = defaultDrawn(model);
  const all = new Set(model.lines.map((l) => l.id));

  it("switching BART off removes BART strokes, names, ends, trunks and BART-only stops, and turns Millbrae into a plain Caltrain stop", () => {
    const noBart = new Set([...def].filter((id) => !id.startsWith("bart:")));
    const body = render(<Diagram model={model} drawn={noBart} />);

    expect(body.querySelectorAll('path[data-system="bart"]')).toHaveLength(0);
    expect(body.querySelectorAll('[data-trunk="bart"]')).toHaveLength(0);
    expect(body.querySelectorAll('[data-line-name^="bart:"]')).toHaveLength(0);
    expect(body.querySelectorAll('[data-end^="bart:"]')).toHaveLength(0);
    expect(body.querySelector('[data-station="bart:901109"]')).toBeNull();
    expect(body.querySelector('[data-station="bart:daly-city-bart"]')).toBeNull();

    const millbrae = body.querySelector('a[data-station="millbrae"]');
    expect(millbrae).not.toBeNull();
    expect(millbrae!.hasAttribute("data-join")).toBe(false);
    expect(body.querySelector('[data-name-of="millbrae"]')).not.toBeNull();
    expect(body.querySelector('[data-name-of="bart:millbrae-bart"]')).toBeNull();
  });

  it("switching one line off removes only that line and updates trunks and stations", () => {
    const noGreen = new Set(def);
    noGreen.delete("bart:green");
    const body = render(<Diagram model={model} drawn={noGreen} />);

    expect(body.querySelectorAll('[data-line="bart:green"]')).toHaveLength(0);
    expect(body.querySelectorAll('[data-line-name="bart:green"]')).toHaveLength(0);
    expect(body.querySelectorAll('[data-end="bart:green"]')).toHaveLength(0);
    // Remaining BART lines stay drawn; no trunk still names bart:green.
    expect(body.querySelectorAll('[data-line="bart:blue"]').length).toBeGreaterThan(0);
    for (const trunk of body.querySelectorAll("[data-trunk]")) {
      expect(trunk.getAttribute("data-lines")!.split(" ")).not.toContain("bart:green");
    }
  });

  it("shows all 4 ties when all 6 systems are drawn and omits ferry/rail ties in default 4 systems", () => {
    const bodyDefault = render(<Diagram model={model} drawn={def} />);
    const bodyAll = render(<Diagram model={model} drawn={all} />);
    expect(bodyDefault.querySelectorAll("[data-tie]")).toHaveLength(2);
    expect(bodyAll.querySelectorAll("[data-tie]")).toHaveLength(4);
    expect(bodyAll.querySelector('[data-tie="bart:embarcadero-bart ferry:san-francisco-ferry-terminal"]')).not.toBeNull();
    expect(bodyAll.querySelector('[data-tie="vta:ps-lick rail:great-america"]')).not.toBeNull();
  });
});

describe("design rules: no text on a line colour, reduced motion, and layout isolation", () => {
  const model = diagramModel();
  const all = new Set(model.lines.map((l) => l.id));

  it("no word sits on a line's colour, and CSS uses ink/ink-2 on canvas/surface with a reduced-motion twin", () => {
    const body = render(<Diagram model={model} drawn={all} />);
    const lineColors = new Set(model.lines.map((l) => l.color.toLowerCase()).filter(Boolean));
    for (const text of body.querySelectorAll("text")) {
      const style = (text.getAttribute("style") ?? "").toLowerCase();
      expect(style).not.toMatch(/background|fill:/);
      for (const c of lineColors) expect(style).not.toContain(c);
    }
    const css = readFileSync(resolve(HERE, "Diagram.module.css"), "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toMatch(/\.name\s*\{[^}]*fill:\s*var\(--ct-ink-2\)/);
    expect(css).toMatch(/\.nameBig\s*\{[^}]*fill:\s*var\(--ct-ink\)/);
    expect(css).toMatch(/\.endBox\s*\{[^}]*fill:\s*var\(--ct-surface\)/);
    expect(css).toMatch(/\.endText\s*\{[^}]*fill:\s*var\(--ct-ink\)/);
  });

  it("keeps layout.json out of client-importable modules (only server.ts imports @caltrip/data/diagram values)", () => {
    for (const file of ["model.ts", "names.ts", "lineName.ts", "Diagram.tsx"]) {
      const src = readFileSync(resolve(HERE, file), "utf8");
      // Type-only imports (`import type ... from "@caltrip/data/diagram"`) are erased at build time; value imports are forbidden.
      expect(src, `${file} must not import layout.json`).not.toMatch(/from\s+["'][^"']*layout\.json["']/);
      const diagramImports = [...src.matchAll(/import\s+(?!type\b)[^;]*["']@caltrip\/data\/diagram["']/g)];
      expect(diagramImports, `${file} must not value-import @caltrip/data/diagram`).toEqual([]);
    }
  });
});

// The view's lazy chunk (./live.tsx) carries the drawing: a value it imported from the map's core would cut that module
// out of the core's chunks and cost every map page's first script (./lines.tsx). So the drawing restates three helpers.
describe("the drawing imports nothing of the map's core at run time", () => {
  it("restates the Area's address and the line colour exactly", () => {
    for (const id of ["san-francisco", "millbrae", "san-jose-diridon"]) expect(areaPath(id)).toBe(shortcutPath("area", id));
    for (const l of diagramModel().lines) expect(swatchColor(l.system, l.color), l.id).toBe(mapSwatch(l.system, l.color));
    expect(swatchColor("ferry", "")).toBe(mapSwatch("ferry", ""));
  });

  it("value-imports only its own folder and the framework, from every module the lazy part carries", () => {
    const values = (path: string) => [...readFileSync(path, "utf8").matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    for (const file of ["live.tsx", "Diagram.tsx", "model.ts", "names.ts", "labels.ts", "marks.ts", "lineName.ts"]) {
      // ../lineParts (WP32) is the one exception: no core module imports it (the line chips and this drawing, both lazy).
      expect(values(resolve(HERE, file)).filter((from) => !from.startsWith("./") && from !== "react" && from !== "../lineParts"), file).toEqual([]);
    }
    expect(values(resolve(HERE, "../lineLabel.ts")), "lineLabel imports no value at all").toEqual([]);
    for (const core of ["../../islands/BayMap.tsx", "../systems.ts", "../words.ts", "../cardWords.ts", "../pane/OnTheMap.tsx", "../bay.tsx"]) {
      expect(values(resolve(HERE, core)).some((from) => /lineLabel$/.test(from)), core).toBe(false);
    }
  });

  // The line switches' rule (WP32) is lazy too, loaded by the island after hydration: the same two guards.
  it("the line switches' rule imports no value, and no core module imports one of it", () => {
    const values = (path: string) => [...readFileSync(path, "utf8").matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(values(resolve(HERE, "../lineSwitch.ts"))).toEqual([]);
    expect(values(resolve(HERE, "../pane/LineChips.tsx")).filter((from) => from !== "@caltrip/ui" && from !== "../lineLabel")).toEqual([]);
    for (const core of ["../../islands/BayMap.tsx", "../systems.ts", "../pane/OnTheMap.tsx", "../bay.tsx"]) {
      expect(values(resolve(HERE, core)).some((from) => /lineSwitch$|LineChips$|lineParts$/.test(from)), core).toBe(false);
    }
  });
});
