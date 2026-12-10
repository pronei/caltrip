// Where a train's card sits, and when it shows (docs/design/map-pane, spec board "Where the train's card sits" and
// "Train's card"). Pure, so it is tested without a map; the controller calls it every frame. In the lazy chunk.
import { DUR } from "@caltrip/ui";

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Side = "right" | "left";

/** The card is this far off its train's mark. */
export const GAP_PX = 16;
/** ...and keeps this far from a control, the pane, the header, the shortcuts and the map's edge. */
export const CLEAR_PX = 12;
/** A card on one side stays there until it would come this far into the room it keeps (never onto what it avoids). */
export const STAY_PX = CLEAR_PX;
/** Resting on a train this long shows its card: the kit's rest (150 ms), as a system card's peek waits. */
export const REST_MS = DUR.rest;
/** The card stays this long after the pointer leaves the train and the card. */
export const LINGER_MS = 300;

const grow = (r: Rect, d: number): Rect => ({ left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d });

/** How far `a` reaches into `b`, in px (the shallower of the two overlaps); 0 when apart. */
function into(a: Rect, b: Rect): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? Math.min(w, h) : 0;
}

/** How far a card at `r` is where it shouldn't be: past the edge, or into what it keeps clear of (with its room). */
function trespass(r: Rect, bounds: Rect, avoid: Rect[]): number {
  const inner = grow(bounds, -CLEAR_PX);
  let worst = Math.max(0, inner.left - r.left, inner.top - r.top, r.right - inner.right, r.bottom - inner.bottom);
  for (const a of avoid) worst = Math.max(worst, into(r, grow(a, CLEAR_PX)));
  return worst;
}

const at = (x: number, y: number, w: number, h: number): Rect => ({ left: x, top: y, right: x + w, bottom: y + h });

/** The card's place on one side: centred on the mark, slid up or down to keep clear of the edges and of what it avoids. */
function onSide(side: Side, mark: Point, w: number, h: number, bounds: Rect, avoid: Rect[]): { rect: Rect; trespass: number } {
  const x = side === "right" ? mark.x + GAP_PX : mark.x - GAP_PX - w;
  const lo = bounds.top + CLEAR_PX, hi = Math.max(lo, bounds.bottom - CLEAR_PX - h);
  const clamp = (y: number) => Math.min(hi, Math.max(lo, y));
  const centred = clamp(mark.y - h / 2);
  // Besides centred: just above or below each thing in the way at this x.
  const ys = [centred];
  for (const a of avoid) if (a.left - CLEAR_PX < x + w && a.right + CLEAR_PX > x) ys.push(clamp(a.top - CLEAR_PX - h), clamp(a.bottom + CLEAR_PX));
  let best = { rect: at(x, centred, w, h), trespass: Infinity };
  for (const y of ys) {
    const r = at(x, y, w, h);
    const t = trespass(r, bounds, avoid);
    if (t < best.trespass || (t === best.trespass && Math.abs(y - centred) < Math.abs(best.rect.top - centred))) best = { rect: r, trespass: t };
  }
  return best;
}

export interface Placement extends Point {
  side: Side;
}

/**
 * Where a train's card goes: right of its mark, `GAP_PX` off, centred on it; flipped left where the right would come
 * too close to a control, the pane or the edge; slid up or down to stay clear. In a busy stretch the side over fewer
 * other marks wins; ties go right. It never covers its own train. A card already on a side stays there until that side
 * would take it onto something (`was`), so it doesn't flicker at the line. Null when the mark isn't in the visible map.
 */
export function placeCard(o: { mark: Point; width: number; height: number; bounds: Rect; avoid: Rect[]; marks?: Point[]; was?: Side }): Placement | null {
  const { mark, width: w, height: h, bounds, avoid } = o;
  const visible = mark.x >= bounds.left && mark.x <= bounds.right && mark.y >= bounds.top && mark.y <= bounds.bottom;
  if (!visible || avoid.some((a) => mark.x >= a.left && mark.x <= a.right && mark.y >= a.top && mark.y <= a.bottom)) return null;
  const right = onSide("right", mark, w, h, bounds, avoid);
  const left = onSide("left", mark, w, h, bounds, avoid);
  const busy = (r: Rect) => (o.marks ?? []).filter((m) => m.x >= r.left && m.x <= r.right && m.y >= r.top && m.y <= r.bottom).length;
  let side: Side;
  if (o.was && (o.was === "right" ? right : left).trespass <= STAY_PX) side = o.was;
  else if (!right.trespass !== !left.trespass) side = right.trespass ? "left" : "right";
  else if (right.trespass || left.trespass) side = left.trespass < right.trespass ? "left" : "right";
  else side = busy(left.rect) < busy(right.rect) ? "left" : "right";
  const r = (side === "right" ? right : left).rect;
  return { x: r.left, y: r.top, side };
}

/**
 * When the card shows, and for which train. The pointer resting on a train for REST_MS shows its card; moving to
 * another train while one shows moves it there at once; leaving the train and the card for LINGER_MS hides it, so the
 * pointer can cross to the card (and use its 7 / 30). Keyboard focus shows and hides it at once.
 */
export class CardIntent {
  shown: string | null = null;
  private onCard = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private show: (id: string | null) => void) {}

  private set(id: string | null) {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (id === this.shown) return;
    this.shown = id;
    this.show(id);
  }

  private later(ms: number, id: string | null) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.set(id), ms);
  }

  /** The pointer is over a train (its id), or over none. */
  hover(id: string | null): void {
    if (id !== null) {
      if (this.shown !== null) this.set(id);
      else this.later(REST_MS, id);
    } else if (this.shown === null) {
      clearTimeout(this.timer);
    } else if (!this.onCard) {
      this.later(LINGER_MS, null);
    }
  }

  /** The pointer came onto the card, or left it. */
  card(on: boolean): void {
    this.onCard = on;
    if (on) clearTimeout(this.timer);
    else if (this.shown !== null) this.later(LINGER_MS, null);
  }

  /** A train's button focused by the keyboard (its id), or focus gone, or Escape: at once. */
  focus(id: string | null): void {
    this.onCard = false;
    this.set(id);
  }

  dispose(): void {
    clearTimeout(this.timer);
  }
}
