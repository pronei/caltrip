// Shunt: how a list narrows. What leaves Departs where it stands; then the rest close up (the list Carries them, by key)
// and what joins Arrives. React 18 and 19 compatible; nothing here moves an element.
import { useEffect, useLayoutEffect, useState } from "react";
import motion from "../../tokens/motion.json";
import { DUR, reducedMotion } from "./values";

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;
const NONE: ReadonlySet<string> = new Set();
const DEPART_MS = DUR.doors * motion.departRatio;

/** Who leaves, who stays (in the new order) and who arrives, between two lists of keys. */
export function shuntPlan(before: readonly string[], after: readonly string[]): { leave: string[]; stay: string[]; arrive: string[] } {
  const was = new Set(before), is = new Set(after);
  return { leave: before.filter((k) => !is.has(k)), stay: after.filter((k) => was.has(k)), arrive: after.filter((k) => !was.has(k)) };
}

type State<T> = { shown: T; target: T; leaving: ReadonlySet<string>; arriving: ReadonlySet<string> };

/**
 * Holds the list on screen while its leavers Depart (165 ms), then shows the new one with its newcomers marked for as
 * long as they Arrive (220 ms). Render `shown`; give a key in `leaving` `ct-depart` and one in `arriving` `ct-arrive`.
 * A change during the Depart replaces the one waiting, without starting the wait again, so nothing queues. With nothing
 * leaving, and always under reduced motion, it swaps at once. `next` must be the same value until it changes (memoise it).
 */
export function useShunt<T>(next: T, keysOf: (value: T) => readonly string[]): { shown: T; leaving: ReadonlySet<string>; arriving: ReadonlySet<string> } {
  const [held, setHeld] = useState<State<T>>({ shown: next, target: next, leaving: NONE, arriving: NONE });
  let state = held;
  if (!Object.is(next, held.target)) {
    const plan = shuntPlan(keysOf(held.shown), keysOf(next));
    if (reducedMotion()) state = { shown: next, target: next, leaving: NONE, arriving: NONE };
    else if (plan.leave.length) state = { shown: held.shown, target: next, leaving: new Set(plan.leave), arriving: NONE };
    // Those still arriving keep arriving: a second keystroke doesn't cut their motion short.
    else state = { shown: next, target: next, leaving: NONE, arriving: new Set([...plan.arrive, ...plan.stay.filter((k) => held.arriving.has(k))]) };
    setHeld(state);
  }
  const departing = state.leaving.size > 0;
  useIsoLayoutEffect(() => {
    if (!departing) return undefined;
    const t = setTimeout(() => setHeld((s) => (s.leaving.size ? { shown: s.target, target: s.target, leaving: NONE, arriving: new Set(shuntPlan(keysOf(s.shown), keysOf(s.target)).arrive) } : s)), DEPART_MS);
    return () => clearTimeout(t);
  }, [departing]);
  const { arriving } = state;
  // After the paint, not with the commit: a long list's first frame is slow, and would use up the Arrive's own time.
  useEffect(() => {
    if (!arriving.size) return undefined;
    const t = setTimeout(() => setHeld((s) => (s.arriving === arriving ? { ...s, arriving: NONE } : s)), DUR.doors);
    return () => clearTimeout(t);
  }, [arriving]);
  return { shown: state.shown, leaving: state.leaving, arriving: state.arriving };
}
