// React hooks over the motion runtime. React 18 and 19 compatible: callers attach the returned
// ref with ref={...}. Layout effects fall back to useEffect on the server to avoid its warning.
import { createElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { carry } from "./carry";
import { move } from "./move";
import { DUR, TRAVEL, reducedMotion } from "./values";

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

/** Attach the ref; the element carries after every commit that moves it. Keys are unique on a page at any moment. */
export function useCarry<T extends HTMLElement>(key: string): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  useIsoLayoutEffect(() => {
    if (ref.current) carry(ref.current, key);
  });
  return ref;
}

/**
 * A list item that glides to its new place when the list around it changes: an `<li>` with useCarry and
 * `data-carry={carryKey}`. It lives beside useCarry so a page's lists cost no module of their own.
 * Give the list `position: relative`, so offsets are measured inside it and a change above it is not a move.
 */
export function CarryItem({ carryKey, children }: { carryKey: string; children?: ReactNode }) {
  return createElement("li", { ref: useCarry<HTMLLIElement>(carryKey), "data-carry": carryKey }, children);
}

/**
 * Keeps a closing surface mounted while it Departs. Call done() from onAnimationEnd.
 * animationend bubbles, so a surface with animated children checks `e.target === e.currentTarget`
 * before calling done(). A 320 ms safety timer (DUR.stop) ends an exit whose event never comes.
 */
export function usePresence(open: boolean): { present: boolean; leaving: boolean; done: () => void } {
  const [held, setHeld] = useState(open);
  const openRef = useRef(open);
  const reduced = reducedMotion();
  const leaving = !open && held && !reduced;

  useIsoLayoutEffect(() => {
    openRef.current = open;
    if (open) setHeld(true);
    else if (reduced) setHeld(false);
  }, [open, reduced]);

  useEffect(() => {
    if (!leaving) return undefined;
    // Safety net: an animation that never reports its end must not strand the surface.
    const t = setTimeout(() => setHeld(false), DUR.stop);
    return () => clearTimeout(t);
  }, [leaving]);

  const done = useCallback(() => {
    if (!openRef.current) setHeld(false);
  }, []);

  return { present: open || leaving, leaving, done };
}

/**
 * Attach the ref to a figure. When value changes (not on mount) the figure slides in 8px: from below if the value rose, from above if it fell.
 * Strings compare lexically, so times must be zero-padded "HH:MM" ("09:59" before "10:00"). One motion hook per element:
 * useRoll and useCarry on the same node would cancel each other's animation.
 */
export function useRoll<T extends HTMLElement>(value: string | number | undefined): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const previous = useRef(value);
  useIsoLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    const el = ref.current;
    if (!el || before === undefined || value === undefined || Object.is(before, value)) return;
    if (typeof before !== typeof value) return;
    const rose = value > before;
    const dy = rose ? TRAVEL[1] : -TRAVEL[1];
    move(el, { transform: "none" }, { from: { transform: `translateY(${dy}px)` }, px: TRAVEL[1], curve: "arrive" });
  }, [value]);
  return ref;
}
