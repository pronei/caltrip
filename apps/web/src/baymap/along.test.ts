import { describe, expect, it } from "vitest";
import raw from "@caltrip/data/generated/network.json";
import type { Network } from "@caltrip/data/network";
import type { LngLat } from "../map/model";
import { measure, pointAt, slice } from "./along";
import { pageNetwork } from "./server";

const LINE: LngLat[] = [[-122.4, 37.6], [-122.39, 37.6], [-122.39, 37.61]];

describe("a point and a stretch of a line", () => {
  it("measures each point's distance along", () => {
    const m = measure(LINE);
    expect(m.at[0]).toBe(0);
    expect(m.at).toHaveLength(3);
    expect(m.lengthM).toBeCloseTo(m.at[2], 6);
    expect(m.at[1]).toBeGreaterThan(800);
  });
  it("halfway along a two-point line is its midpoint", () => {
    const m = measure([[-122.4, 37.6], [-122.38, 37.62]]);
    const p = pointAt(m, m.lengthM / 2);
    expect(p.at[0]).toBeCloseTo(-122.39, 6);
    expect(p.at[1]).toBeCloseTo(37.61, 6);
    expect(p.bearing).toBeGreaterThan(0);
    expect(p.bearing).toBeLessThan(90);
  });
  it("before 0 and past the end it is the ends", () => {
    const m = measure(LINE);
    expect(pointAt(m, -50).at).toEqual(LINE[0]);
    expect(pointAt(m, m.lengthM + 50).at).toEqual(LINE[2]);
  });
  it("a stretch starts and ends on the interpolated points and keeps the vertices between", () => {
    const m = measure(LINE);
    const a = 300, b = m.at[1] + 300;
    const s = slice(m, a, b);
    expect(s).toHaveLength(3);
    expect(s[0]).toEqual(pointAt(m, a).at);
    expect(s[1]).toEqual(LINE[1]);
    expect(s[2]).toEqual(pointAt(m, b).at);
    expect(slice(m, b, a)).toEqual([...s].reverse());
  });
  it("a stretch within one segment, or of no length, still has two points", () => {
    const m = measure(LINE);
    expect(slice(m, 100, 200)).toHaveLength(2);
    expect(slice(m, 100, 100)).toHaveLength(2);
  });
  it("the page measures every line within 0.5% of the network file's length (the service's)", () => {
    const net = raw as unknown as Network;
    let n = 0;
    for (const s of net.systems)
      for (const l of s.lines) {
        const got = measure(l.shape as LngLat[]).lengthM;
        expect(Math.abs(got - l.lengthM) / l.lengthM, l.id).toBeLessThan(0.005);
        n++;
      }
    expect(n).toBeGreaterThan(20);
  });
  it("the page's lines carry their length", () => {
    const l = pageNetwork().lines.find((x) => x.id === "caltrain")!;
    expect(l.lengthM).toBeGreaterThan(70_000);
  });
});
