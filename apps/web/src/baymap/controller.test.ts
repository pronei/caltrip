// @vitest-environment jsdom
// The controller's per-frame placing, without MapLibre: the map's size is read once a frame, before any write.
import { describe, expect, it } from "vitest";
import type { LngLat } from "../map/model";
import { lineInBox, placeChips, screenOf } from "./controller";

/** A map container whose size reads are counted, and a marks layer with `n` Caltrain chips. */
function scene(n: number) {
  const reads = { width: 0, height: 0 };
  const container = {
    get clientWidth() { reads.width++; return 800; },
    get clientHeight() { reads.height++; return 600; },
  } as unknown as HTMLElement;
  const trains = document.createElement("div");
  for (let i = 0; i < n; i++) trains.append(document.createElement("button"));
  trains.querySelectorAll("button").forEach((b, i) => (b.dataset.train = String(600 + i)));
  // A projection that puts [x, y] at (x, y) px.
  const project = (p: LngLat) => ({ x: p[0], y: p[1] });
  return { reads, container, trains, project };
}

describe("one frame's placing", () => {
  it("reads the map's size once, however many chips it writes", () => {
    const { reads, container, trains, project } = scene(20);
    const at = new Map<string, LngLat>(Array.from({ length: 20 }, (_, i) => [String(600 + i), [10 * i, 10 * i]]));
    const on = screenOf(container, project);
    placeChips(trains, at, on);
    on([5, 5]); // the badge, after the chips
    expect(reads).toEqual({ width: 1, height: 1 });
  });

  it("puts each chip on its train, and hides one not drawn or more than 40px off the map", () => {
    const { container, trains, project } = scene(3);
    placeChips(trains, new Map<string, LngLat>([["600", [100, 50]], ["601", [900, 50]]]), screenOf(container, project));
    const [a, b, c] = trains.querySelectorAll<HTMLElement>("button");
    expect(a.style.transform).toBe("translate3d(100px, 50px, 0px)");
    expect(a.style.visibility).toBe("");
    expect(b.style.visibility).toBe("hidden");
    expect(c.style.visibility).toBe("hidden");
  });

  it("with the names to keep clear of, writes each shown chip's spot beside its dot (#187)", () => {
    const { container, trains, project } = scene(3);
    trains.querySelectorAll<HTMLElement>("button").forEach((b, i) => {
      const label = document.createElement("span");
      Object.defineProperty(label, "offsetWidth", { value: 32 });
      b.append(label);
      b.dataset.direction = i === 1 ? "nb" : "sb";
    });
    trains.querySelectorAll<HTMLElement>("button")[2].dataset.mode = "dot";
    // A name right of the first train's dot.
    const namesUnder = (b: { left: number; right: number; top: number; bottom: number }) => (b.left < 170 && b.right > 110 && b.top < 58 && b.bottom > 42 ? 1 : 0);
    const at = new Map<string, LngLat>([["600", [100, 50]], ["601", [400, 50]], ["602", [600, 50]]]);
    placeChips(trains, at, screenOf(container, project), namesUnder);
    const [a, b, c] = trains.querySelectorAll<HTMLElement>("button");
    expect(a.dataset.side).toBe("left");
    expect(b.dataset.side).toBe("left");
    expect(c.dataset.side).toBeUndefined(); // a dot has no chip
    // Without a look this frame, the spots stay as they were.
    placeChips(trains, at, screenOf(container, project));
    expect(a.dataset.side).toBe("left");
  });
});

describe("whether a system's line is on screen", () => {
  // A projection that puts [x, y] at (x, y) px, and the visible map from (100, 50) to (700, 550).
  const project = (p: LngLat) => ({ x: p[0], y: p[1] });
  const box = { left: 100, top: 50, right: 700, bottom: 550 };
  it("is when a point of it is inside the visible map", () => {
    expect(lineInBox([[0, 0], [300, 300], [900, 900]], project, box)).toBe(true);
  });
  it("is when it only passes through, between two points outside", () => {
    expect(lineInBox([[0, 300], [900, 300]], project, box)).toBe(true);
    expect(lineInBox([[50, 0], [750, 600]], project, box)).toBe(true);
  });
  it("isn't when it stays outside, under the padding or beyond the map", () => {
    expect(lineInBox([[0, 0], [90, 600]], project, box)).toBe(false);
    expect(lineInBox([[0, 20], [800, 20]], project, box)).toBe(false);
    // Past a corner: both ends outside, and the segment misses the box.
    expect(lineInBox([[0, 100], [100, 0]], project, box)).toBe(false);
    expect(lineInBox([], project, box)).toBe(false);
  });
});
