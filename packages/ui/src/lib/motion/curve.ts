// Curves as functions of progress, for animation driven by requestAnimationFrame and MapLibre
// camera easing (the map). Its own module so pages that only animate with CSS and the Web
// Animations API never load the solver.
import { EASE, type Curve } from "./values";

/** A CSS cubic-bezier() as a function of progress 0–1, solved the way browsers do. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const solve = (target: number) => {
    let t = target;
    for (let i = 0; i < 8; i++) {
      const err = x(t) - target;
      if (Math.abs(err) < 1e-6) return t;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0, hi = 1;
    t = target;
    while (hi - lo > 1e-7) {
      const v = x(t);
      if (Math.abs(v - target) < 1e-6) break;
      if (v < target) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : y(solve(t)));
}

/** A curve as a function of progress 0–1. */
export function curveFn(curve: Curve): (t: number) => number {
  const [x1, y1, x2, y2] = EASE[curve];
  return cubicBezier(x1, y1, x2, y2);
}
