// carry(): FLIP for elements that change place. An element glides from where its key was last
// seen. Safe to import on the server: nothing here touches window or document until called.
//
// Positions are measured from layout (offsetLeft/offsetTop, which ignore transforms and every
// kind of scroll), not from the rect alone, so a glide in flight, a scrolled window, a fixed
// element and a scrolling container never read as a move.
import { move } from "./move";
import { reducedMotion } from "./values";

type Seen = {
  el: WeakRef<HTMLElement>;
  parent: Element | null;
  ox: number;
  oy: number;
  /** Layout position in document coordinates (rect minus the transform in flight, plus window scroll). */
  x: number;
  y: number;
};

const seen = new Map<string, Seen>();
const gliding = new WeakMap<HTMLElement, Animation>();

/** The translation of a computed `matrix(a, b, c, d, e, f)`; anything else counts as none. */
function translation(el: HTMLElement): { x: number; y: number } {
  const m = /^matrix\(([^)]+)\)$/.exec(String(getComputedStyle(el).transform ?? "").trim());
  const v = m ? m[1].split(",").map(Number) : [];
  return v.length === 6 && v.every(Number.isFinite) ? { x: v[4], y: v[5] } : { x: 0, y: 0 };
}

/**
 * Records where el is under `key`. If `key` was last seen somewhere else on the page, glides el
 * from there. The same element under its key is measured by layout offsets (offsetLeft/offsetTop
 * against the same offsetParent), so scroll and its own transform in flight never read as a move.
 * Give the list `position: relative` so the offsets are measured inside it: then a change above
 * the list is not a move either. A different element under the key (or a new offsetParent) is
 * measured by document position, which assumes no nested-container scroll happened since.
 * A hidden element (zero size) is forgotten, so it does not glide from a stale place when it
 * comes back. `quiet` records the place and returns null without starting or cancelling anything.
 * Under reduced motion it records the place and returns null: the element is simply in its new place.
 */
export function carry(el: HTMLElement, key: string, quiet?: boolean): Animation | null {
  const r = el.getBoundingClientRect();
  // A hidden element has no place: forget the key rather than keep a stale one.
  if (r.width === 0 && r.height === 0) return void seen.delete(key), null;
  const t = translation(el);
  const now: Seen = {
    el: new WeakRef(el),
    parent: el.offsetParent,
    ox: el.offsetLeft,
    oy: el.offsetTop,
    x: r.left - t.x + window.scrollX,
    y: r.top - t.y + window.scrollY,
  };
  const was = seen.get(key);
  seen.set(key, now);
  // Under reduced motion a change of place is instant: the record is kept, nothing animates.
  if (!was || quiet || reducedMotion()) return null;

  const same = was.el.deref() === el && was.parent === now.parent;
  const dx = same ? was.ox - now.ox : was.x - now.x;
  const dy = same ? was.oy - now.oy : was.y - now.y;
  if (Math.hypot(dx, dy) < 1) return null;
  // Continue from the visual position: layout delta plus whatever transform is still in flight.
  const sx = same ? dx + t.x : dx;
  const sy = same ? dy + t.y : dy;
  gliding.get(el)?.cancel();
  const a = move(el, { transform: "none" }, {
    from: { transform: `translate(${sx}px, ${sy}px)` },
    curve: "glide",
    px: Math.hypot(sx, sy),
  });
  if (a) gliding.set(el, a);
  return a;
}
