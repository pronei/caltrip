// The picked train's badge (boards 69, 72, 73): a 28px disc in its system's colour (Caltrain's is ink), its kind's
// glyph in surface at 19px, a 2px surface ring and a small shadow, and the picked pulse: a 2px ink ring 6px out on the
// kit's one Signal clock. It is decoration for sighted riders: what a screen reader hears about a pick is the pane's.
// One host element in the map's marks layer holds it, and the controller keeps that host over the picked train; the
// badge loads with the controller (chrome.ts), as it only ever shows on a map that is up.
import type { SystemId } from "@caltrip/data/network";
import { brake, curveFn, DUR, easing, Icon, KIND_ICON, move, usePresence, type Curve } from "@caltrip/ui";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import s from "./Badge.module.css";

/** The dot it grows from and the disc it becomes (px); the glyph is drawn from GLYPH_AT up. */
const DOT = 12, DISC = 28, GLYPH_AT = 22;
/** Arrive: the braking distance of its growth, which floors at 180 ms (Depart is the kit's three quarters of it). */
const IN_MS = brake(DISC - DOT);
const size = (px: number) => ({ width: `${px}px`, height: `${px}px` });

/** How far (ms) into a move of `ms` along `curve` it is `fraction` of the way (by the curve's output). */
function crossing(curve: Curve, ms: number, fraction: number): number {
  const ease = curveFn(curve);
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < fraction) lo = mid;
    else hi = mid;
  }
  return hi * ms;
}

/**
 * When (ms into a move of `ms` along `curve`) a disc growing or shrinking between DOT and DISC crosses GLYPH_AT:
 * `fraction` is how far along the size that is (10/16 growing, 6/16 shrinking). To the nearest millisecond.
 */
export function glyphAt(curve: Curve, ms: number, fraction: number): number {
  return Math.round(crossing(curve, ms, fraction));
}

/**
 * While a move takes the disc from `from` to `to` px over `ms` along `curve`, when its glyph is hidden: { start, end }
 * in ms, or null when it shows throughout. The glyph is drawn only while the disc is GLYPH_AT or more, so a disc that
 * grows from under it hides its glyph from the start until it crosses (rounded up); one that shrinks hides it from the
 * frame it falls under (rounded down), or from the start if it already is, to the end. Wherever the move starts: an
 * Arrive cut short by a Depart, or a Depart cut short by a new pick.
 */
export function glyphHidden(from: number, to: number, curve: Curve, ms: number): { start: number; end: number } | null {
  if (to >= from) return from >= GLYPH_AT ? null : { start: 0, end: Math.ceil(crossing(curve, ms, (GLYPH_AT - from) / (to - from))) };
  return from < GLYPH_AT ? { start: 0, end: ms } : { start: Math.floor(crossing(curve, ms, (from - GLYPH_AT) / (from - to))), end: ms };
}

/** The glyph held hidden for `glyphHidden`'s span of this move (and after it, when the disc is shrinking), and shown otherwise. */
function holdGlyph(g: HTMLElement, from: number, to: number, curve: Curve, ms: number) {
  for (const x of g.getAnimations()) x.cancel();
  const h = glyphHidden(from, to, curve, ms);
  if (h) g.animate([{ visibility: "hidden" }, { visibility: "hidden" }], { delay: h.start, duration: Math.max(1, h.end - h.start), fill: to < from ? "forwards" : "none" });
}

/** A Signal loop that starts now joins the one clock (beat(): phase 0 at the document's start) on its next beat. */
function onNextBeat(el: Element, after: number) {
  const now = Number(document.timeline.currentTime ?? 0);
  for (const a of el.getAnimations()) a.startTime = Math.ceil((now + after) / DUR.signal) * DUR.signal;
}

/** Caltrain's colour Rolls between its service's (the dot's) and ink; from where it is if it is part way. */
function roll(el: HTMLElement, from: string | null, to: string | null, ms: number) {
  const now = getComputedStyle(el).backgroundColor;
  for (const a of el.getAnimations()) a.cancel();
  const base = getComputedStyle(el).backgroundColor;
  // Held at the end only on the way out (the badge is gone then); on the way in the stylesheet's ink takes over.
  el.animate([{ backgroundColor: from ?? now }, { backgroundColor: to ?? base }], { duration: ms, easing: easing("roll"), fill: to ? "forwards" : "none" });
}

export function Badge(p: {
  system: SystemId;
  /** Caltrain's service, so its colour can Roll to ink. */
  service?: "express" | "limited" | "local";
  /** While its system is the only one on: the line's own colour, as the ring. */
  lineColor?: string;
  reduced: boolean;
  /** False once the pick is closed or its train no longer drawn: it Departs back to the dot, then is gone. */
  open?: boolean;
}) {
  const open = p.open ?? true;
  const { present, leaving, done } = usePresence(open);
  const disc = useRef<HTMLSpanElement>(null), fill = useRef<HTMLSpanElement>(null), glyph = useRef<HTMLSpanElement>(null), pulse = useRef<HTMLSpanElement>(null);
  const arrived = useRef(false);
  const rolls = p.system === "caltrain" && Boolean(p.service);

  useLayoutEffect(() => {
    const d = disc.current, f = fill.current, g = glyph.current;
    if (p.reduced || !d || !f || !g || typeof d.animate !== "function") return;
    const service = () => getComputedStyle(d.parentElement!).getPropertyValue("--badge-from").trim();
    if (leaving) {
      // Out: the pulse has stopped (it isn't drawn while leaving); the disc Departs back to the dot, the glyph goes
      // under 22px, Caltrain's colour Rolls back to its service's; then it is gone.
      const from = d.getBoundingClientRect().width;
      const a = move(d, size(DOT), { px: DISC - DOT, curve: "depart" });
      if (!a) return done();
      const ms = Number(a.effect?.getTiming().duration ?? 0);
      if (rolls) roll(f, null, service(), ms);
      holdGlyph(g, from, DOT, "depart", ms);
      // Gone: picked again later, it arrives from the dot again.
      const gone = () => {
        arrived.current = false;
        done();
      };
      a.addEventListener("finish", gone);
      return () => a.removeEventListener("finish", gone);
    }
    // In: the disc grows from the dot (Arrive), Caltrain's Rolls from its service colour to ink, the glyph is whole
    // from 22px, and the pulse starts on the clock's next beat once it is at rest. Picked again while it was leaving,
    // it grows back from where it is, its glyph hidden until it is 22px again.
    const first = !arrived.current;
    arrived.current = true;
    const from = first ? DOT : d.getBoundingClientRect().width;
    const a = move(d, size(DISC), first ? { from: size(DOT), px: DISC - DOT, curve: "arrive" } : { px: DISC - DOT, curve: "arrive" });
    if (rolls) roll(f, first ? service() : null, null, IN_MS);
    holdGlyph(g, from, DISC, "arrive", Number(a?.effect?.getTiming().duration ?? IN_MS));
    if (pulse.current) onNextBeat(pulse.current, IN_MS);
    return undefined;
    // A new pick is a new badge (the island keys it by the train), so only coming and going matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  if (!present) return null;
  return (
    <span
      className={s.root}
      data-badge=""
      data-kind={KIND_ICON[p.system]}
      data-system={p.system}
      data-service={rolls ? p.service : undefined}
      data-still={p.reduced ? "" : undefined}
      style={p.lineColor ? ({ "--badge-ring": p.lineColor } as CSSProperties) : undefined}
    >
      {leaving ? null : p.reduced ? <span className={s.still} data-pulse="" /> : <span ref={pulse} className={`${s.pulse} ct-signal`} data-pulse="" />}
      <span ref={disc} className={s.disc} data-disc="">
        <span ref={fill} className={s.fill} data-fill="" />
      </span>
      <span ref={glyph} className={s.glyph} data-glyph="">
        <Icon name={KIND_ICON[p.system]} size={19} />
      </span>
    </span>
  );
}
