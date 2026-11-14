// move(): a retargeting wrapper round the Web Animations API. An element that is already moving
// continues from where it is instead of jumping. tick(): optional haptics. Safe to import on the
// server: nothing here touches window, document or navigator until called.
import motion from "../../tokens/motion.json";
import { brake } from "./brake";
import { easing, reducedMotion, type Curve } from "./values";

export type MoveOptions = { from?: Keyframe; curve?: Curve; ms?: number; px?: number };

const running = new WeakMap<HTMLElement, Animation>();

function duration({ curve = "arrive", ms, px }: MoveOptions): number {
  if (ms !== undefined) return ms;
  const d = brake(px ?? 0);
  return curve === "depart" ? Math.round(d * motion.departRatio) : d;
}

/**
 * Animates el to `to`. If el is already moving, continues from where it is. Returns null when nothing animates.
 * `to` (and `from`) hold style properties only: no offset, easing or composite keys. A retarget should name the same
 * properties as the move it interrupts; a property the new move leaves out snaps to its end state.
 */
export function move(el: HTMLElement, to: Keyframe, opts: MoveOptions = {}): Animation | null {
  const last = running.get(el);
  // The entry can outlive its animation (cancelled elsewhere, finish handler replaced): trust playState.
  const previous = last && last.playState !== "finished" && last.playState !== "idle" ? last : undefined;
  let start: Keyframe = opts.from ?? {};
  if (previous || !opts.from) {
    const cs = getComputedStyle(el) as unknown as Record<string, string>;
    start = {};
    // Callers pass style properties only (no offset, easing or composite).
    for (const k in to) (start as Record<string, unknown>)[k] = cs[k];
  }
  if (previous) {
    previous.cancel();
    running.delete(el);
  }
  Object.assign(el.style, to);
  if (reducedMotion() || typeof el.animate !== "function") return null;
  const a = el.animate([start, to], { duration: duration(opts), easing: easing(opts.curve ?? "arrive") });
  running.set(el, a);
  const forget = () => {
    if (running.get(el) === a) running.delete(el);
  };
  a.addEventListener("finish", forget);
  a.addEventListener("cancel", forget);
  return a;
}

/** A short vibration for a landing or a change. Off under reduced motion, before any user gesture, or where unsupported. */
export function tick(kind: "land" | "change"): void {
  if (reducedMotion() || typeof navigator === "undefined") return;
  if (typeof navigator.vibrate !== "function" || !navigator.userActivation?.hasBeenActive) return;
  navigator.vibrate(kind === "land" ? 10 : [10, 40, 10]);
}
