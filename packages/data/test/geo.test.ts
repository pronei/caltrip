/** Where one track leaves another, on made-up lines near the equator: 0.001° is about 111 m. */
import { describe, expect, it } from "vitest";
import { apartFrom, closest, lengthM } from "../src/core/geo.ts";
import type { LngLat } from "../src/core/types.ts";

const main: LngLat[] = [[0, 0], [0.01, 0]];

it("finds the line's nearest point, how far along it is and how far away", () => {
  const { point, along, away } = closest(main, [0.004, 0.001]);
  expect(point[0]).toBeCloseTo(0.004, 9);
  expect(point[1]).toBeCloseTo(0, 9);
  expect(Math.round(along)).toBe(lengthM([[0, 0], [0.004, 0]]));
  expect(Math.round(away)).toBe(111);
});

describe("the pieces of a track apart from another", () => {
  it("are none where it runs beside it", () => {
    expect(apartFrom([[0.01, 0.0001], [0.005, 0.0001], [0, 0.0001]], main, 25)).toEqual([]);
  });
  it("leave it and come back to it, ending on it", () => {
    const pieces = apartFrom([[0.01, 0.0001], [0.007, 0.0001], [0.006, 0.001], [0.004, 0.001], [0.003, 0.0001], [0, 0.0001]], main, 25);
    expect(pieces).toHaveLength(1);
    const [piece] = pieces;
    expect(piece!.slice(1, -1)).toEqual([[0.006, 0.001], [0.004, 0.001]]);
    for (const [end, lon] of [[piece![0]!, 0.007], [piece!.at(-1)!, 0.003]] as const) {
      expect(end[0]).toBeCloseTo(lon, 9);
      expect(end[1]).toBeCloseTo(0, 9);
    }
  });
  it("run on past its end, and begin before its start", () => {
    expect(apartFrom([[0.008, 0], [0.012, 0]], main, 25).map((p) => p.at(-1))).toEqual([[0.012, 0]]);
    expect(apartFrom([[-0.002, 0], [0.005, 0]], main, 25).map((p) => p[0])).toEqual([[-0.002, 0]]);
  });
  it("are the whole of one that never comes near", () => {
    const far: LngLat[] = [[0, 1], [0.01, 1]];
    expect(apartFrom(far, main, 25)).toEqual([far]);
  });
});
