// carry(): FLIP for elements that change place. An element glides from where its key was last
// seen. Safe to import on the server: nothing here touches window or document until called.
import { brake } from "./brake";
import { move } from "./move";
import { reducedMotion } from "./values";

const seen = new Map<string, { x: number; y: number }>();

/** Records where el is under `key`. If `key` was last seen somewhere else on the page, glides el from there. */
export function carry(el: HTMLElement, key: string): Animation | null {
  const r = el.getBoundingClientRect();
  // A hidden element has no place; recording it would poison the key.
  if (r.width === 0 && r.height === 0) return null;
  // Document coordinates, so scrolling alone never reads as a move.
  const here = { x: r.left + window.scrollX, y: r.top + window.scrollY };
  const was = seen.get(key);
  seen.set(key, here);
  if (!was) return null;
  const dx = was.x - here.x;
  const dy = was.y - here.y;
  const px = Math.hypot(dx, dy);
  if (px < 1) return null;
  if (reducedMotion()) {
    return typeof el.animate === "function" ? el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }) : null;
  }
  return move(el, { transform: "none" }, { from: { transform: `translate(${dx}px, ${dy}px)` }, curve: "glide", ms: brake(px) });
}
