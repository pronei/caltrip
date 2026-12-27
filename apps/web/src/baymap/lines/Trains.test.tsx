// @vitest-environment jsdom
// The trains' layer (WP31, item 1): a mark for every train of a drawn line, in the state that says how its place is
// known; Caltrain's chip on the side its names are not; the 7px dot at Whole network; the Badge on the picked train;
// a pointer's buttons in an aria-hidden layer; nothing until the stream or the timetable has given trains; each mark
// on its line's own point, the timetable's Caltrain trains where the island has them; a new report a Glide, and at
// once under reduced motion; a press on a station's painted mark under a train's target is the station's. jsdom has
// no layout: positions are read from the transforms the layer sets. The kit's TrainMark comes from the Bay mode when wanted (../bay.tsx, mocked
// here so its arrival can be held back), and the layer imports nothing that would cut a chunk out of a first script.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { TrainMark } from "@caltrip/ui";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chipSpots } from "./chipSpots";
import { defaultDrawn, pointAt, SCALE, SIZES, type DiagramModel, type DiagramSize } from "./model";
import { diagramModel } from "./server";
import { glideS, JUMP_S, loadTrainMark, PLACE_MS, TrainsLayer, type TrainsLayerProps } from "./Trains";
import { trainS } from "./trainPlace";

/** The Bay mode, held back until a test lets it arrive. */
const bayArrives = vi.hoisted(() => {
  let open!: () => void;
  const ready = new Promise<void>((r) => (open = r));
  return { ready, open };
});
vi.mock("../bay", async () => {
  await bayArrives.ready;
  const kit = await import("@caltrip/ui");
  return { bay: { pane: { TrainMark: kit.TrainMark } } };
});

const HERE = dirname(fileURLToPath(import.meta.url));

const model: DiagramModel = diagramModel();
const drawn = defaultDrawn(model);
const stopOf = (lineId: string, i: number) => {
  const st = model.lines.find((l) => l.id === lineId)!.stops[i]!;
  return { id: model.stations[st.station]!.id, s: st.s, side: model.stations[st.station]!.side };
};
const T0 = Date.parse("2026-11-26T19:40:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function bart(id: string, o: Partial<NetworkVehicle> = {}): NetworkVehicle {
  const a = stopOf("bart:yellow", 3), b = stopOf("bart:yellow", 4);
  return {
    id, system: "bart", line: "bart:yellow", alongM: 1500, asOf: iso(T0), source: "estimated", provenance: "live",
    prev: { station: a.id, alongM: 1000, at: iso(T0 - 60_000) }, next: { station: b.id, alongM: 2000, at: iso(T0 + 60_000) },
    ...o,
  } as NetworkVehicle;
}
function caltrain(id: string, i: number, o: Partial<NetworkVehicle> = {}): NetworkVehicle {
  const a = stopOf("caltrain", i), b = stopOf("caltrain", i + 1);
  return {
    id, system: "caltrain", line: "caltrain", alongM: 1500, asOf: iso(T0), source: "reported", provenance: "live", label: `Local ${id}`,
    prev: { station: a.id, alongM: 1000, at: iso(T0 - 60_000) }, next: { station: b.id, alongM: 2000, at: iso(T0 + 60_000) },
    ...o,
  } as NetworkVehicle;
}

let host: HTMLDivElement, root: Root;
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

const base = (o: Partial<TrainsLayerProps> = {}): TrainsLayerProps => ({
  model, drawn, size: "lines", vehicles: [], caltrain: new Map(), colorOf: (l) => model.lines.find((x) => x.id === l)!.color,
  clock: () => T0, reduced: false, picked: null, onPick: () => {}, ...o,
});
const show = (p: TrainsLayerProps) => act(() => root.render(createElement(TrainsLayer, p)));
const mark = (id: string) => host.querySelector<HTMLElement>(`[data-train="${CSS.escape(id)}"]`);
/** The mark's place in px from its transform. */
const at = (id: string) => {
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(mark(id)!.style.transform)!;
  return { x: Number(m[1]), y: Number(m[2]) };
};

// First, while the Bay mode (and with it the kit's TrainMark) has not arrived.
describe("before the kit's TrainMark is here", () => {
  it("another system's train is already its mark's button, picked by a tap, and its TrainMark is drawn once it comes", async () => {
    const onPick = vi.fn();
    show(base({ vehicles: [bart("bart:1"), caltrain("152", 3)], onPick }));
    const b = mark("bart:1")!;
    expect(b.tagName).toBe("BUTTON");
    expect(b.querySelector("[data-state]"), "no TrainMark yet").toBeNull();
    expect(b.style.transform).toMatch(/^translate\(/);
    act(() => b.click());
    expect(onPick).toHaveBeenCalledWith("bart:1");
    // Caltrain's chip is the core's TrainChip and never waits.
    expect(mark("152")!.querySelector("[data-chip]")).not.toBeNull();
    bayArrives.open();
    await act(async () => void (await loadTrainMark()));
    expect(mark("bart:1")!.querySelector("[data-state]")?.getAttribute("data-state")).toBe("estimated");
  });
});

describe("the trains' layer", () => {
  beforeAll(async () => {
    bayArrives.open();
    await loadTrainMark();
  });

  it("draws nothing until the stream or the timetable has given trains", () => {
    show(base({ vehicles: null }));
    const layer = host.querySelector("[data-trains]")!;
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.children).toHaveLength(0);
  });

  it("a mark for each state, another system's in its line's own colour", () => {
    const old = iso(T0 - 120_000);
    show(base({
      vehicles: [
        bart("bart:r", { source: "reported" }),
        bart("bart:a", { source: "reported", asOf: old }),
        bart("bart:e", { source: "estimated" }),
        bart("bart:t", { source: "timetable" }),
      ],
    }));
    const states = Object.fromEntries(["r", "a", "e", "t"].map((k) => [k, mark(`bart:${k}`)!.getAttribute("data-state")]));
    expect(states).toEqual({ r: "reported", a: "ageing", e: "estimated", t: "timetable" });
    for (const k of ["r", "a", "e", "t"]) {
      const tm = mark(`bart:${k}`)!.querySelector<HTMLElement>("[data-state]")!;
      expect(tm.getAttribute("data-state")).toBe(states[k]);
      expect(tm.style.getPropertyValue("--ct-tmk")).toBe("#ffff33");
    }
  });

  it("every mark is a pointer's: a button out of the tab order in the aria-hidden layer, with what selection reads", () => {
    show(base({ vehicles: [bart("bart:1"), caltrain("152", 3)] }));
    const marks = host.querySelectorAll("[data-trains] > [data-train]");
    expect(marks).toHaveLength(2);
    for (const m of marks) {
      expect(m.tagName).toBe("BUTTON");
      expect(m.getAttribute("type")).toBe("button");
      expect(m.getAttribute("tabindex")).toBe("-1");
    }
    expect(mark("bart:1")!.dataset).toMatchObject({ line: "bart:yellow", system: "bart" });
    expect(mark("152")!.dataset).toMatchObject({ line: "caltrain", system: "caltrain" });
  });

  it("a tap picks through onPick, and goes no further than the mark", () => {
    const onPick = vi.fn(), outer = vi.fn();
    host.addEventListener("click", outer);
    show(base({ vehicles: [bart("bart:1")], onPick }));
    act(() => mark("bart:1")!.click());
    expect(onPick).toHaveBeenCalledWith("bart:1");
    expect(outer).not.toHaveBeenCalled();
  });

  it("Caltrain's is the kit's TrainChip with its number, where chipSpots puts it, with an arrow its way", () => {
    // A stop whose name is to the east, and one to the west, standing at each.
    const cal = model.lines.find((l) => l.id === "caltrain")!;
    const east = cal.stops.findIndex((_, i) => i < cal.stops.length - 1 && stopOf("caltrain", i).side.includes("E"));
    const west = cal.stops.findIndex((_, i) => i < cal.stops.length - 1 && stopOf("caltrain", i).side.includes("W"));
    expect(east).toBeGreaterThanOrEqual(0);
    expect(west).toBeGreaterThanOrEqual(0);
    const vs = [caltrain("101", east, { standing: stopOf("caltrain", east).id }), caltrain("102", west, { standing: stopOf("caltrain", west).id, reverse: true })];
    show(base({ vehicles: vs, caltrain: new Map([["101", { service: "express", direction: "sb" }]]) }));
    const chip = (id: string) => mark(id)!.querySelector<HTMLElement>("[data-chip]")!;
    // The side is chipSpots' (its own tests hold the rule): the layer asks for each train at its own place and way.
    const spots = chipSpots(model, drawn, "lines", [
      { id: "101", line: "caltrain", s: trainS(model, vs[0]!, T0)!.s, direction: "sb" },
      { id: "102", line: "caltrain", s: trainS(model, vs[1]!, T0)!.s, direction: "nb" },
    ]);
    expect(chip("101").getAttribute("data-side")).toBe(spots.get("101"));
    expect(chip("102").getAttribute("data-side")).toBe(spots.get("102"));
    expect(chip("101").textContent).toContain("101");
    expect(chip("101").textContent).toContain("Express");
    // Without the island's word, the view's own: "Local 102", running toward San Francisco.
    expect(chip("102").textContent).toContain("Local");
    expect(chip("102").getAttribute("data-way")).toBe("nb");
    expect(chip("101").getAttribute("data-way")).toBe("sb");
    // Caltrain runs down the drawing: southbound's arrow points down (0°), northbound's up (180°).
    expect(mark("101")!.style.getPropertyValue("--way")).toBe("0.0deg");
    expect(mark("102")!.style.getPropertyValue("--way")).toBe("180.0deg");
    expect(chip("101").querySelector("svg path")).not.toBeNull();
  });

  it("at Whole network a train is a 7px dot: Caltrain's Signal red, another's its line's own, and no chip", () => {
    show(base({ size: "network", vehicles: [bart("bart:1"), caltrain("152", 3)] }));
    expect(host.querySelector("[data-trains]")!.getAttribute("data-size")).toBe("network");
    expect(mark("152")!.querySelector("[data-dot]")).not.toBeNull();
    const css = readFileSync(resolve(HERE, "Trains.module.css"), "utf8");
    expect(css).toMatch(/\.dot \{[^}]*width: 7px; height: 7px;[^}]*background: var\(--ct-signal\)/);
    expect(css).toMatch(/\.layer\[data-size="network"\] \.chip \{ display: none; \}/);
    expect(css).toMatch(/\.layer\[data-size="network"\] \{ --tm-k: 0\.636;/); // 11 px × 0.636 = 7 px
    expect(css).toMatch(/\.mark \{[^}]*width: var\(--ct-target\); height: var\(--ct-target\);/);
  });

  it("the picked train is the Badge, on its mark", () => {
    show(base({ vehicles: [bart("bart:1"), bart("bart:2")], picked: "bart:2" }));
    expect(mark("bart:2")!.hasAttribute("data-picked")).toBe(true);
    expect(mark("bart:2")!.querySelector("[data-badge]")!.getAttribute("data-system")).toBe("bart");
    expect(mark("bart:1")!.hasAttribute("data-picked")).toBe(false);
    expect(mark("bart:1")!.querySelector("[data-badge]")).toBeNull();
  });

  it("the train whose row has focus is ringed", () => {
    show(base({ vehicles: [bart("bart:1"), bart("bart:2")], ringed: "bart:1" }));
    expect(mark("bart:1")!.hasAttribute("data-ringed")).toBe(true);
    expect(mark("bart:1")!.querySelector("[data-ring]")).not.toBeNull();
    expect(mark("bart:2")!.querySelector("[data-ring]")).toBeNull();
  });

  it("a train of a line not drawn, or with no stop on the diagram, has no mark", () => {
    const noYellow = new Set([...drawn].filter((id) => id !== "bart:yellow"));
    const { prev: _p, next: _n, ...bare } = bart("bart:2");
    show(base({ drawn: noYellow, vehicles: [bart("bart:1"), caltrain("152", 3)] }));
    expect(mark("bart:1")).toBeNull();
    expect(mark("152")).not.toBeNull();
    show(base({ vehicles: [bare as NetworkVehicle] }));
    expect(mark("bart:2")).toBeNull();
  });

  it.each(SIZES)("at %s each mark is on its line's own point", (size: DiagramSize) => {
    show(base({ size, vehicles: [bart("bart:1"), caltrain("152", 3)] }));
    for (const v of [bart("bart:1"), caltrain("152", 3)]) {
      const s = trainS(model, v, T0)!;
      const p = pointAt(model, s.line, s.s, { drawn, size })!;
      expect(at(v.id).x).toBeCloseTo(p.x * SCALE[size], 1);
      expect(at(v.id).y).toBeCloseTo(p.y * SCALE[size], 1);
    }
  });

  it("moves on by the page's clock with motion, and holds its report's place under reduced motion", () => {
    let now = T0;
    show(base({ vehicles: [bart("bart:1")], clock: () => now }));
    const first = at("bart:1");
    now = T0 + 30_000;
    show(base({ vehicles: [bart("bart:1")], clock: () => now, size: "lines" }));
    const later = at("bart:1");
    expect(Math.hypot(later.x - first.x, later.y - first.y)).toBeGreaterThan(1);
    show(base({ vehicles: [bart("bart:1")], clock: () => now, reduced: true }));
    expect(at("bart:1").x).toBeCloseTo(first.x, 1);
    expect(at("bart:1").y).toBeCloseTo(first.y, 1);
  });

  it("a new report Glides from where the mark was; under reduced motion it is there at once", () => {
    const moved = bart("bart:1", { alongM: 1900, asOf: iso(T0 + 1000) });
    const spy = vi.spyOn(performance, "now").mockReturnValue(1000);
    show(base({ vehicles: [bart("bart:1")] }));
    const was = at("bart:1");
    show(base({ vehicles: [moved] }));
    // The report came at this instant: the mark has not moved yet.
    expect(at("bart:1")).toEqual(was);
    spy.mockReturnValue(1000 + 10_000);
    show(base({ vehicles: [moved] }));
    const target = pointAt(model, "bart:yellow", trainS(model, moved, T0)!.s, { drawn, size: "lines" })!;
    expect(at("bart:1").x).toBeCloseTo(target.x, 1);
    act(() => root.unmount());
    root = createRoot(host);
    spy.mockReturnValue(5000);
    show(base({ vehicles: [bart("bart:1")], reduced: true }));
    const still = at("bart:1");
    show(base({ vehicles: [moved], reduced: true }));
    const now = at("bart:1");
    const there = pointAt(model, "bart:yellow", trainS(model, moved, Date.parse(moved.asOf))!.s, { drawn, size: "lines" })!;
    expect(now.y).not.toBeCloseTo(still.y, 1);
    expect(now.x).toBeCloseTo(there.x, 1);
    expect(now.y).toBeCloseTo(there.y, 1);
  });

  it("asks the page for a frame only to place its marks, four times a second, and every frame only while one Glides", () => {
    // The page's frames and timers by hand, a frame every 16 ms: a phone left on Lines must be let idle between placements.
    let perf = 1000, id = 0;
    vi.spyOn(performance, "now").mockImplementation(() => perf);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const queue = new Map<number, FrameRequestCallback>();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => (queue.set(++id, cb), id));
    vi.stubGlobal("cancelAnimationFrame", (n: number) => queue.delete(n));
    /** Runs the page for `ms`: how many frames the layer asked for. */
    const run = (ms: number) => {
      let asked = 0;
      for (let t = 0; t < ms; t += 16) {
        perf += 16;
        vi.advanceTimersByTime(16);
        const due = [...queue.values()];
        queue.clear();
        asked += due.length;
        for (const cb of due) cb(perf);
      }
      return asked;
    };
    try {
      let now = T0;
      const moved = bart("bart:1", { alongM: 1900, asOf: iso(T0 + 1000) });
      show(base({ vehicles: [bart("bart:1")], clock: () => now }));
      run(32);
      // Nothing Glides: a frame each PLACE_MS.
      expect(run(1000)).toBeLessThanOrEqual(Math.ceil(1000 / PLACE_MS) + 1);
      // A new report: a frame each 16 ms while it Glides, 600 ms at most, and then it is where the report puts it.
      show(base({ vehicles: [moved], clock: () => now }));
      expect(run(640)).toBeGreaterThan(30);
      const target = pointAt(model, "bart:yellow", trainS(model, moved, T0)!.s, { drawn, size: "lines" })!;
      expect(at("bart:1").x).toBeCloseTo(target.x, 1);
      expect(at("bart:1").y).toBeCloseTo(target.y, 1);
      expect(run(1000)).toBeLessThanOrEqual(Math.ceil(1000 / PLACE_MS) + 1);
      // At those frames the marks still move on by the clock.
      const was = at("bart:1");
      now = T0 + 30_000;
      run(PLACE_MS + 32);
      expect(Math.hypot(at("bart:1").x - was.x, at("bart:1").y - was.y)).toBeGreaterThan(1);
      // Gone, it leaves nothing asking.
      act(() => root.unmount());
      root = createRoot(host);
      expect(queue.size).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("a Caltrain train only the timetable places (no stop from the view) is drawn where the island has it on the map", () => {
    const a = stopOf("caltrain", 4), b = stopOf("caltrain", 5);
    // As ../network.ts › timetableVehicles makes it with no live service: its metres and way, no stop.
    const tt = { id: "152", system: "caltrain", line: "caltrain", alongM: 5000, reverse: false, asOf: iso(T0), source: "timetable", provenance: "schedule" } as NetworkVehicle;
    show(base({ vehicles: [tt], caltrain: new Map([["152", { service: "local", direction: "sb", between: [a.id, b.id], fraction: 0.5 }]]) }));
    expect(mark("152")!.getAttribute("data-state")).toBe("timetable");
    expect(mark("152")!.querySelector("[data-chip]")!.textContent).toContain("152");
    const p = pointAt(model, "caltrain", (a.s + b.s) / 2, { drawn, size: "lines" })!;
    expect(at("152").x).toBeCloseTo(p.x, 1);
    expect(at("152").y).toBeCloseTo(p.y, 1);
    // Without the island's place there is nothing to put it by.
    show(base({ vehicles: [tt], caltrain: new Map([["152", { service: "local", direction: "sb" }]]) }));
    expect(mark("152")).toBeNull();
  });

  it("the later report is drawn on top", () => {
    show(base({ vehicles: [bart("bart:new", { asOf: iso(T0 + 5000) }), bart("bart:old", { asOf: iso(T0) })] }));
    const order = [...host.querySelectorAll("[data-train]")].map((m) => m.getAttribute("data-train"));
    expect(order).toEqual(["bart:old", "bart:new"]);
  });
});

// A train's target is 44px, wider than what is drawn of it: a press in it on a station's painted mark is the station's.
// jsdom has no hit testing, so the page's answer to elementsFromPoint is set by each case.
describe("a press on a station's mark under a train's target", () => {
  let drawing: HTMLDivElement, pressed: Element[], hits: (top: Element) => Element[];
  beforeAll(async () => {
    bayArrives.open();
    await loadTrainMark();
  });
  beforeEach(() => {
    drawing = document.createElement("div");
    drawing.innerHTML =
      `<svg><g data-station="bart:x"><path data-paint=""></path></g>` +
      `<a data-station="caltrain-y"><rect data-hit="lines"></rect><path data-paint=""></path></a><path data-line="bart:yellow"></path></svg>`;
    document.body.append(drawing);
    pressed = [];
    drawing.addEventListener("click", (e) => pressed.push(e.target as Element));
    const layer = () => host.querySelector("[data-trains]")!;
    hits = (top) => [top, ...(top === mark("bart:1") ? [] : [mark("bart:1")!]), layer()];
  });
  afterEach(() => {
    drawing.remove();
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });
  const under = (list: () => Element[]) => Object.defineProperty(document, "elementsFromPoint", { value: () => list(), configurable: true });
  const press = (el: Element, detail = 1) => act(() => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail, clientX: 30, clientY: 40 })));

  it("on the station's painted mark, outside the train's own, it is handed to the station: the train isn't picked", () => {
    const onPick = vi.fn();
    show(base({ vehicles: [bart("bart:1")], onPick }));
    const paint = drawing.querySelector('[data-station="bart:x"] path')!;
    under(() => [...hits(mark("bart:1")!), paint, drawing.querySelector("svg")!]);
    press(mark("bart:1")!);
    expect(onPick).not.toHaveBeenCalled();
    expect(pressed).toEqual([paint]);
  });

  it("on the train's own mark, it is the train's, a station under it or not", () => {
    const onPick = vi.fn();
    show(base({ vehicles: [bart("bart:1")], onPick }));
    const part = mark("bart:1")!.querySelector("[data-part]")!;
    under(() => [...hits(part), drawing.querySelector('[data-station="bart:x"] path')!]);
    press(part);
    expect(onPick).toHaveBeenCalledWith("bart:1");
    expect(pressed).toEqual([]);
  });

  it("over a Caltrain stop's empty target, a line or nothing, it is the train's; and a click from a key always is", () => {
    const onPick = vi.fn();
    show(base({ vehicles: [bart("bart:1")], onPick }));
    for (const below of [drawing.querySelector("[data-hit]")!, drawing.querySelector("[data-line]")!, drawing.querySelector("svg")!]) {
      under(() => [...hits(mark("bart:1")!), below]);
      press(mark("bart:1")!);
    }
    under(() => [...hits(mark("bart:1")!), drawing.querySelector('[data-station="bart:x"] path')!]);
    press(mark("bart:1")!, 0);
    expect(onPick).toHaveBeenCalledTimes(4);
    expect(pressed).toEqual([]);
  });
});

describe("glideS", () => {
  it("Glides along the line, 600 ms at most", () => {
    expect(glideS(10, 20, 0, false)).toBe(10);
    const mid = glideS(10, 20, 300, false);
    expect(mid).toBeGreaterThan(10);
    expect(mid).toBeLessThan(20);
    expect(glideS(10, 20, 600, false)).toBe(20);
  });
  it("is there at once over a jump, and under reduced motion", () => {
    expect(glideS(0, JUMP_S + 1, 0, false)).toBe(JUMP_S + 1);
    expect(glideS(10, 20, 0, true)).toBe(20);
  });
});

// The layer rides in the Lines view's lazy part: a value it imported from a module some page's first script carries
// would cut that module out into a chunk of its own, which the page pays for (the kit's TrainMark from here cost /map/
// 216 B and put it over the 70 KB limit of the time). So it imports only what the core already holds or only lazy chunks hold.
describe("the layer imports nothing that cuts a first script's chunk", () => {
  const values = (file: string) =>
    [...readFileSync(resolve(HERE, file), "utf8").matchAll(/^import\s+(?!type\b)([^;]*?)from\s+["']([^"']+)["']/gm)].map((m) => ({ names: m[1]!, from: m[2]! }));

  it("value-imports only its own folder, the framework, the core's TrainChip and chips, and the lazy chunks' moving and Badge", () => {
    // ../chips and the kit's TrainChip are in every map page's core; ../moving rides with the controller and ../Badge
    // with the chrome, both lazy.
    const allowed: Record<string, string[]> = {
      "Trains.tsx": ["react", "@caltrip/ui", "../Badge", "../chips", "../moving"],
      "trainPlace.ts": ["../moving"],
      "chipSpots.ts": [],
      "gesture.ts": [],
    };
    for (const [file, ok] of Object.entries(allowed)) {
      const outside = values(file).map((v) => v.from).filter((from) => !from.startsWith("./") && !from.endsWith(".module.css"));
      expect(outside.filter((from) => !ok.includes(from)), file).toEqual([]);
    }
    const kit = values("Trains.tsx").filter((v) => v.from === "@caltrip/ui").map((v) => v.names.replace(/[{}\s]/g, ""));
    expect(kit, "of the kit, only TrainChip").toEqual(["TrainChip"]);
  });

  it("takes TrainMark from the Bay mode, an entry the island already loads lazily, which hands the kit's own", async () => {
    const src = readFileSync(resolve(HERE, "Trains.tsx"), "utf8");
    expect(src).toContain("import(\"../bay\")");
    // An import() of the pane's shared module itself made it an entry of its own and cost /map/ 149 B.
    expect(src).not.toContain("import(\"../pane/part\")");
    const real = await vi.importActual<typeof import("../bay")>("../bay");
    expect(real.bay.pane.TrainMark).toBe(TrainMark);
  });
});
