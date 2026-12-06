// @vitest-environment jsdom
// The controller's per-frame placing, without MapLibre: the map's size is read once a frame, before any write.
import { describe, expect, it } from "vitest";
import type { LngLat } from "../map/model";
import { placeChips, screenOf } from "./controller";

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
});
