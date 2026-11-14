import { describe, expect, it } from "vitest";
import { brake, brakeZoom, curveFn, easing } from "../src/lib/motion";

describe("brake", () => {
  it("grows with the square root of distance, clamped", () => {
    expect(brake(0)).toBe(180);
    expect(brake(40)).toBe(209);
    expect(brake(400)).toBe(400);
    expect(brake(10000)).toBe(640);
  });
  it("ignores direction and non-finite input", () => {
    expect(brake(-40)).toBe(209);
    expect(brake(NaN)).toBe(180);
  });
});

describe("brakeZoom", () => {
  it("scales with zoom levels, clamped between Doors and 640", () => {
    expect(brakeZoom(0)).toBe(220);
    expect(brakeZoom(1.25)).toBe(320);
    expect(brakeZoom(5)).toBe(640);
    expect(brakeZoom(-5)).toBe(640);
    expect(brakeZoom(9)).toBe(640);
  });
});

describe("curves", () => {
  it("renders CSS timing functions", () => {
    expect(easing("arrive")).toBe("cubic-bezier(0, 0, 0.2, 1)");
  });
  it("never overshoots", () => {
    for (const c of ["arrive", "depart", "glide", "roll"] as const)
      for (let t = 0; t <= 1; t += 0.01) {
        const y = curveFn(c)(t);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
  });
  it("arrive has no ease-in; depart starts from rest", () => {
    expect(curveFn("arrive")(0.1)).toBeGreaterThan(0.1);
    expect(curveFn("depart")(0.1)).toBeLessThan(0.05);
  });
});
