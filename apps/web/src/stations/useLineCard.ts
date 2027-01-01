import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { SystemId } from "@caltrip/data/network";
import { DUR, reducedMotion } from "@caltrip/ui";

/** From a chip to its card, or along to the next chip: how long the pointer may be on neither. */
const GRACE_MS = 80;
const LEAVE_MS = 120;
/** A scroll past this is the rider moving on. */
const SCROLL_PX = 12;
/** A switch changes the list, and the page under it, for about as long as Shunt takes. */
const QUIET_MS = 700;

/** What a card needs under its chip: its head, its foot and about three lines. */
const ROOM_PX = 300;

const CHIP = "[data-chip]", CARD = "[data-line-card]";
const within = (target: unknown, selector: string) => target instanceof Element && target.closest(selector) !== null;
const chipOf = (system: SystemId) => document.querySelector<HTMLElement>(`[data-chip="${system}"] button`);
const firstSwitch = () => document.querySelector<HTMLElement>(`${CARD} [role=switch]`);
/** On a short or zoomed screen the page goes up, as far as the chip's own top, until the card fits above the tab bar. */
function makeRoom(system: SystemId) {
  const chip = chipOf(system)?.getBoundingClientRect();
  if (!chip) return;
  const bar = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0; // app.css: the tab bar's height
  const up = Math.min(ROOM_PX - (innerHeight - bar - chip.bottom), chip.top - 8);
  if (up > 0) scrollBy({ top: up, behavior: "instant" });
}
/** Whether resting a pointer means anything here. Asked at each move: a laptop can gain a mouse. */
const canHover = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

export type LineCardApi = {
  /** Whose card is showing, also while it leaves. */
  open: SystemId | null;
  leaving: boolean;
  /** A finger opened it, or nothing here can hover: it closes by a tap elsewhere, not by moving away. */
  touch: boolean;
  chip(system: SystemId): { onPointerEnter(e: PointerEvent): void; onPointerLeave(e: PointerEvent): void; onKeyDown(e: KeyboardEvent): void };
  card: { onPointerEnter(): void; onPointerLeave(e: PointerEvent): void; onKeyDown(e: KeyboardEvent): void };
  /** A chip was pressed: by "mouse", "touch", "pen", or "" from the keyboard. */
  pressed(system: SystemId | "all", pointerType: string): void;
  /** The page scrolled to `top`. */
  scrolled(top: number): void;
  /** The next scroll is the list settling, not the rider. */
  quiet(): void;
  close(focusBack?: boolean): void;
};

/**
 * When the card of a system's lines opens and closes. In: a mouse resting 150 ms on its chip, a press, or Down on the
 * chip. Out: the mouse leaving both chip and card, a press or focus elsewhere, Escape, or a scroll of the page. By touch
 * it opens only by a tap, a second tap on its chip closes it, and a tap elsewhere closes it and does nothing else.
 * `multi` is the systems with a card: those with several lines. The chips carry `data-chip`, the card `data-line-card`.
 */
export function useLineCard(multi: ReadonlySet<SystemId>): LineCardApi {
  const [{ open, leaving, touch }, set] = useState<{ open: SystemId | null; leaving: boolean; touch: boolean }>({ open: null, leaving: false, touch: false });
  // What the handlers read: several can run between two renders.
  const now = useRef({ open: null as SystemId | null, top: 0, from: 0, quiet: false, goIn: false });
  const timers = useRef<{ rest?: ReturnType<typeof setTimeout>; leave?: ReturnType<typeof setTimeout>; gone?: ReturnType<typeof setTimeout>; quiet?: ReturnType<typeof setTimeout> }>({});
  const t = timers.current, at = now.current;

  const still = () => { clearTimeout(t.rest); clearTimeout(t.leave); };
  const show = (system: SystemId, byTouch: boolean) => {
    still();
    clearTimeout(t.gone);
    // The last card's switches go with it: focus on one goes to the new card's chip, not to nowhere.
    if (at.open && at.open !== system && within(document.activeElement, CARD)) chipOf(system)?.focus({ preventScroll: true });
    at.open = system;
    at.from = at.top;
    set({ open: system, leaving: false, touch: byTouch });
  };
  const close = (focusBack = false) => {
    still();
    const was = at.open;
    if (!was) return;
    at.goIn = false;
    at.open = null; // from here it is on its way out, and a chip entered now starts its rest again
    if (focusBack || within(document.activeElement, CARD)) chipOf(was)?.focus({ preventScroll: true });
    const gone = () => set((s) => ({ ...s, open: null, leaving: false }));
    clearTimeout(t.gone);
    if (reducedMotion()) return gone();
    set((s) => ({ ...s, leaving: true }));
    t.gone = setTimeout(gone, LEAVE_MS);
  };
  const closeSoon = () => { clearTimeout(t.leave); t.leave = setTimeout(() => close(), GRACE_MS); };
  const scrolled = (top: number) => {
    at.top = top;
    if (at.quiet) at.from = top;
    else if (at.open && Math.abs(top - at.from) > SCROLL_PX) close();
  };
  const quiet = () => {
    at.quiet = true;
    clearTimeout(t.quiet);
    t.quiet = setTimeout(() => { at.quiet = false; }, QUIET_MS);
  };
  /** Opened on purpose, by a press or Down: the page may move for it. Resting a mouse never moves the page. */
  const roomFor = (system: SystemId) => { quiet(); makeRoom(system); };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !at.open) return;
    e.stopPropagation();
    close(true);
  };

  // Down from the chip: into the card, once it is there.
  useLayoutEffect(() => {
    if (!open || !at.goIn) return;
    at.goIn = false;
    firstSwitch()?.focus({ preventScroll: true });
  }, [open, leaving]);

  const live = useRef({ close, scrolled, quiet });
  live.current = { close, scrolled, quiet };
  useEffect(() => {
    at.top = scrollY;
    const onScroll = () => live.current.scrolled(scrollY);
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      for (const id of Object.values(timers.current)) clearTimeout(id);
    };
  }, []);

  // The ways out that are elsewhere on the page. There as soon as the card is: a quick Tab must not get past them.
  const showing = open !== null && !leaving;
  useLayoutEffect(() => {
    if (!showing) return undefined;
    const elsewhere = (e: Event) => !within(e.target, CHIP) && !within(e.target, CARD);
    const onDown = (e: globalThis.PointerEvent) => {
      if (!elsewhere(e)) return;
      if (e.pointerType === "touch") swallowTap();
      live.current.close();
    };
    // Focus that lands in the card may scroll the page to show it: that isn't the rider moving on.
    const onFocus = (e: FocusEvent) => { if (elsewhere(e)) live.current.close(); else if (within(e.target, CARD)) live.current.quiet(); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") live.current.close(); };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
    };
  }, [showing]);

  return {
    open, leaving, touch,
    chip: (system) => ({
      onPointerEnter(e) {
        if (e.pointerType === "touch" || !canHover()) return;
        still();
        if (at.open === system) return;
        if (!multi.has(system)) { if (at.open) closeSoon(); return; }
        if (at.open) show(system, false);
        else t.rest = setTimeout(() => show(system, false), DUR.rest);
      },
      onPointerLeave(e) {
        if (e.pointerType === "touch" || !canHover()) return;
        clearTimeout(t.rest);
        if (at.open) closeSoon();
      },
      onKeyDown(e) {
        escape(e);
        if (e.key !== "ArrowDown" || !multi.has(system)) return;
        e.preventDefault();
        roomFor(system);
        if (at.open === system) return firstSwitch()?.focus({ preventScroll: true });
        at.goIn = true;
        show(system, !canHover());
      },
    }),
    card: {
      onPointerEnter: still,
      onPointerLeave(e) {
        if (e.pointerType === "touch" || !canHover()) return;
        // Back to a chip: that chip's own enter decides.
        if (within(e.relatedTarget, CHIP)) closeSoon();
        else close();
      },
      onKeyDown: escape,
    },
    pressed(system, pointerType) {
      if (system === "all" || !multi.has(system)) close();
      else if (at.open === system && pointerType === "touch") close();
      else {
        roomFor(system);
        if (at.open !== system) show(system, pointerType === "touch" || !canHover());
        else still();
      }
    },
    scrolled,
    quiet,
    close,
  };
}

/** The tap now under way opens nothing and focuses nothing: it only closed the card. A swipe has no click, so it ends with the finger's lift. */
function swallowTap() {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); if (e.type === "click") done(); };
  const done = () => {
    for (const type of ["mousedown", "click"]) document.removeEventListener(type, stop, true);
    document.removeEventListener("pointerdown", done, true);
    document.removeEventListener("pointercancel", done, true);
  };
  for (const type of ["mousedown", "click"]) document.addEventListener(type, stop, true);
  document.addEventListener("pointercancel", done, true);
  // The next press, whatever became of this one. Added after this pointerdown has gone by.
  setTimeout(() => document.addEventListener("pointerdown", done, true));
}
