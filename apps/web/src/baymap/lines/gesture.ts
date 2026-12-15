// Size by gesture on the Lines region (WP31, item 4): a pinch, or ctrl and the wheel, steps the diagram's three sizes
// once per gesture, about the point under the fingers or the pointer (the view's step keeps it where it was). The page
// itself never zooms: the region takes `touch-action: pan-x pan-y`, so a finger still scrolls it but a pinch is the
// page's to read, and ctrl and the wheel (which is also how Chrome and Firefox deliver a trackpad's pinch) is taken
// from the browser. Safari's trackpad pinch comes as its own gesture events, taken the same way. The zoom buttons stay,
// so nothing depends on the gesture (WCAG 2.5.7).
// One step per gesture: from the fingers' first touch until they lift, from Safari's gesturestart to its gestureend,
// and for the wheel until it has been still for QUIET_MS. A pinch is seen by touch events and by pointer events at
// once in most browsers; whichever crosses the line first steps, and the other is the same gesture.

/** Fingers this many times further apart, or closer, is a step. */
export const PINCH_RATIO = 1.25;
/** This much ctrl-wheel travel (px) is a step: one notch of a mouse wheel (100) or a short trackpad pinch. */
export const WHEEL_STEP = 40;
/** The wheel's gesture ends when it has sent nothing for this long (ms). */
export const QUIET_MS = 250;

type At = { x: number; y: number };
type Two = { d0: number; at: At };

const LINE_PX = 16;
const PAGE_PX = 400;

/** The two contacts' distance and their middle. */
function spread(a: At, b: At): { d: number; at: At } {
  return { d: Math.hypot(a.x - b.x, a.y - b.y), at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

/** A press that moves less than this far (px) before it lifts is still a click, not a drag. */
export const DRAG_SLOP = 5;
const SWALLOW_MS = 400;

/**
 * Dragging the region pans it (the owner's review, 2026-12-15): a mouse or a pen held down on the drawing and moved
 * past DRAG_SLOP scrolls the region with it, `data-dragging` set while it moves (the grabbing cursor) and the click
 * the press ends in swallowed, so a drag never picks what it began on. A shorter move is a click as before. A finger
 * already scrolls the region natively and is left alone. Nothing here animates, so reduced motion changes nothing.
 * `data-drag` says the region can be dragged (the grab cursor, only once script has attached this). Returns its undo.
 */
export function attachDrag(region: HTMLElement): () => void {
  let press: { id: number; x: number; y: number; left: number; top: number; moving: boolean } | null = null;
  // Until when a click is the drag's: the one its release makes comes at once, and a later one is the rider's own.
  let swallowUntil = 0;

  /** The press is over without a drag's click to swallow: released somewhere the region never heard, or lost. */
  const drop = () => {
    if (press && region.hasPointerCapture?.(press.id)) region.releasePointerCapture(press.id);
    press = null;
    region.removeAttribute("data-dragging");
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    // A press still held here is stale (its release went elsewhere): this one replaces it.
    if (press) drop();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, left: region.scrollLeft, top: region.scrollTop, moving: false };
    swallowUntil = 0;
  };
  const onMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    // No button held: the release happened off the region, so this is a hover, not a drag.
    if ((e.buttons & 1) === 0) return drop();
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.moving) {
      if (Math.hypot(dx, dy) < DRAG_SLOP) return;
      press.moving = true;
      region.setAttribute("data-dragging", "");
      try {
        region.setPointerCapture(e.pointerId);
      } catch {
        // A pointer already gone: the move still pans.
      }
    }
    region.scrollLeft = press.left - dx;
    region.scrollTop = press.top - dy;
  };
  const onUp = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    // A release off the region, before the drag took capture, began nothing to swallow.
    const mine = press.moving && (region.hasPointerCapture?.(e.pointerId) || region.contains(e.target as Node | null));
    swallowUntil = mine ? performance.now() + SWALLOW_MS : 0;
    drop();
  };
  // Capture lost (the browser's or another element's) ends the press like a release would, with nothing to swallow.
  const onLost = (e: PointerEvent) => {
    if (press && e.pointerId === press.id && press.moving) drop();
  };
  // The click a drag ends in is the drag's: it reaches neither the drawing nor the region's own handler.
  const onClick = (e: MouseEvent) => {
    if (performance.now() > swallowUntil) return;
    swallowUntil = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // A Caltrain stop is a link: held and moved, a browser would start dragging the link itself instead.
  const onDragStart = (e: DragEvent) => e.preventDefault();

  const on: [string, EventListener, AddEventListenerOptions][] = [
    ["pointerdown", onDown as EventListener, { passive: true }],
    ["pointermove", onMove as EventListener, { passive: true }],
    ["lostpointercapture", onLost as EventListener, { passive: true }],
    ["click", onClick as EventListener, { capture: true }],
    ["dragstart", onDragStart as EventListener, {}],
  ];
  // The release is heard wherever it happens, the region or not, so a press can't outlive its button.
  const onWindow: [string, EventListener, AddEventListenerOptions][] = [
    ["pointerup", onUp as EventListener, { passive: true, capture: true }],
    ["pointercancel", onUp as EventListener, { passive: true, capture: true }],
  ];
  const win = region.ownerDocument.defaultView ?? window;
  for (const [type, fn, opts] of on) region.addEventListener(type, fn, opts);
  for (const [type, fn, opts] of onWindow) win.addEventListener(type, fn, opts);
  region.setAttribute("data-drag", "");
  return () => {
    for (const [type, fn, opts] of on) region.removeEventListener(type, fn, opts);
    for (const [type, fn, opts] of onWindow) win.removeEventListener(type, fn, opts);
    region.removeAttribute("data-drag");
    region.removeAttribute("data-dragging");
  };
}

/** A pinch, or ctrl and the wheel, on the region: one step per gesture, with the point under the fingers or pointer in client px. Returns its undo. */
export function attachSizeGesture(region: HTMLElement, o: { step(dir: 1 | -1, at: { x: number; y: number }): void }): () => void {
  let stepped = false;
  let touch: Two | null = null;
  let pointers: Two | null = null;
  let safari: At | null = null;
  let wheel: { acc: number; timer: ReturnType<typeof setTimeout> } | null = null;
  const down = new Map<number, At>();

  /** A gesture is over when nothing is under way: the next one may step again. */
  const settle = () => {
    if (!touch && !pointers && !safari && !wheel) stepped = false;
  };
  const fire = (dir: 1 | -1, at: At) => {
    if (stepped) return;
    stepped = true;
    o.step(dir, at);
  };
  const pinched = (two: Two, d: number) => {
    if (two.d0 <= 0) return;
    const r = d / two.d0;
    if (r >= PINCH_RATIO) fire(1, two.at);
    else if (r <= 1 / PINCH_RATIO) fire(-1, two.at);
  };

  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    // Never the page's zoom: the diagram's size is the region's to step.
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? PAGE_PX : 1);
    if (wheel) clearTimeout(wheel.timer);
    const acc = (wheel?.acc ?? 0) + dy;
    wheel = {
      acc,
      timer: setTimeout(() => {
        wheel = null;
        settle();
      }, QUIET_MS),
    };
    // Up, or fingers apart on a trackpad, is in.
    if (Math.abs(acc) >= WHEEL_STEP) fire(acc < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
  };

  const onTouch = (e: TouchEvent) => {
    const t = e.touches;
    if (t.length >= 2) {
      const s = spread({ x: t[0]!.clientX, y: t[0]!.clientY }, { x: t[1]!.clientX, y: t[1]!.clientY });
      if (!touch) touch = { d0: s.d, at: s.at };
      else pinched(touch, s.d);
    } else if (touch) {
      touch = null;
      settle();
    }
  };

  // Fingers only: a touch pointer is captured where it went down, so its lift comes back here wherever it lifts.
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    if (e.type === "pointerdown" || e.type === "pointermove") {
      if (e.type === "pointermove" && !down.has(e.pointerId)) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    } else down.delete(e.pointerId);
    if (down.size >= 2) {
      const [a, b] = [...down.values()];
      const s = spread(a!, b!);
      if (!pointers) pointers = { d0: s.d, at: s.at };
      else pinched(pointers, s.d);
    } else if (pointers) {
      pointers = null;
      settle();
    }
  };

  // Safari's own: `scale` is the fingers' spread since the gesture began.
  const onGesture = (e: Event) => {
    e.preventDefault();
    const g = e as Event & { scale?: number; clientX?: number; clientY?: number };
    if (e.type === "gestureend") {
      safari = null;
      return settle();
    }
    if (!safari) {
      const r = region.getBoundingClientRect();
      safari = { x: g.clientX ?? r.left + region.clientWidth / 2, y: g.clientY ?? r.top + region.clientHeight / 2 };
    }
    const sc = g.scale ?? 1;
    if (sc >= PINCH_RATIO) fire(1, safari);
    else if (sc <= 1 / PINCH_RATIO) fire(-1, safari);
  };

  const was = region.style.touchAction;
  region.style.touchAction = "pan-x pan-y";
  const on: [string, EventListener, AddEventListenerOptions][] = [
    ["wheel", onWheel as EventListener, { passive: false }],
    ...(["touchstart", "touchmove", "touchend", "touchcancel"] as const).map((t): [string, EventListener, AddEventListenerOptions] => [t, onTouch as EventListener, { passive: true }]),
    ...(["pointerdown", "pointermove", "pointerup", "pointercancel"] as const).map((t): [string, EventListener, AddEventListenerOptions] => [t, onPointer as EventListener, { passive: true }]),
    ...(["gesturestart", "gesturechange", "gestureend"] as const).map((t): [string, EventListener, AddEventListenerOptions] => [t, onGesture, { passive: false }]),
  ];
  for (const [type, fn, opts] of on) region.addEventListener(type, fn, opts);
  return () => {
    for (const [type, fn, opts] of on) region.removeEventListener(type, fn, opts);
    if (wheel) clearTimeout(wheel.timer);
    region.style.touchAction = was;
  };
}
