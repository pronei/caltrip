// The motion tokens as functions, for animation driven by requestAnimationFrame and MapLibre camera easing.
// tokens.css (packages/ui/scripts/build-tokens.mjs) is the source; the literals here are only fallbacks.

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

function fromCss(name: string, fallback: [number, number, number, number]) {
  const raw = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name);
  const m = /cubic-bezier\(([^)]+)\)/.exec(raw);
  const v = m ? m[1].split(",").map(Number) : [];
  return cubicBezier(...((v.length === 4 && v.every(Number.isFinite) ? v : fallback) as [number, number, number, number]));
}

function msFromCss(name: string, fallback: number): number {
  const raw = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? (raw.endsWith("ms") ? n : n * 1000) : fallback;
}

export interface Motion {
  /** Doors: sheets, disclosures and the map's tier snaps. Settles, never overshoots. */
  doors: (t: number) => number;
  /** Glide: train markers moving to a new position. */
  glide: (t: number) => number;
  doorsMs: number;
}

export function readMotion(): Motion {
  return {
    doors: fromCss("--ct-ease-doors", [0.2, 0, 0, 1]),
    glide: fromCss("--ct-ease-glide", [0.3, 0, 0.2, 1]),
    doorsMs: msFromCss("--ct-dur-doors", 220),
  };
}

/** A tier snap covers five zoom levels; the Doors curve over 220 ms would be a jolt, so snaps take longer on the same curve. */
export const SNAP_MS = 640;
/** How long a train marker glides to its new position after a feed update. */
export const GLIDE_MS = 2000;

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
