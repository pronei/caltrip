import { useCallback, useEffect, useRef, useState } from "react";
import { DUR } from "../../lib/motion/values";
import type { SystemCardState } from "./SystemCard";

/**
 * The state of a list of SystemCards: which one peeks and which are pinned. A mouse resting on a head for `restMs`
 * (the motion tokens' `rest`, 150 ms) peeks that card, and leaving the head ends the peek at once; one card peeks at a time, so a sweep down the list
 * opens nothing. `toggle` pins or unpins, and that card then waits for the pointer to leave its head before it can
 * peek again; so does a card whose peek Escape ended. A pinned card never peeks; several can be pinned. Which way a
 * peek opens is the card's to measure (SystemCard), once, as it starts to peek.
 */
export function useSystemCards<K extends string>(restMs = DUR.rest): {
  stateOf(id: K): SystemCardState;
  head(id: K, over: boolean): void;
  toggle(id: K): void;
  pinned: readonly K[];
} {
  const [pinned, setPinnedState] = useState<readonly K[]>([]);
  const [peek, setPeekState] = useState<K | null>(null);
  // Refs mirror the state so the handlers and the timer read what is current, not what their render saw.
  const pinnedRef = useRef<readonly K[]>(pinned);
  const peekRef = useRef<K | null>(peek);
  /** The head a mouse is on, if any. */
  const over = useRef<K | null>(null);
  /** Cards toggled while the pointer was on their head: they don't peek until it has left. */
  const quiet = useRef(new Set<K>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<K | null>(null);

  const setPinned = (next: readonly K[]) => {
    pinnedRef.current = next;
    setPinnedState(next);
  };
  const setPeek = (next: K | null) => {
    if (peekRef.current === next) return;
    peekRef.current = next;
    setPeekState(next);
  };
  const clear = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    pending.current = null;
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  // Escape ends a peek wherever focus is (content shown on hover must be dismissible, WCAG 1.4.13), and the card
  // stays closed until the pointer has left its head. It never unpins. Listened for only while a card peeks.
  useEffect(() => {
    if (peek === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || peekRef.current !== peek) return;
      if (over.current === peek) quiet.current.add(peek);
      setPeek(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [peek]);

  const head = useCallback(
    (id: K, isOver: boolean) => {
      if (!isOver) {
        if (over.current === id) over.current = null;
        quiet.current.delete(id);
        if (pending.current === id) clear();
        if (peekRef.current === id) setPeek(null);
        return;
      }
      over.current = id;
      // Entering a head cancels any other card's rest, and ends any other card's peek: one peeks at a time.
      clear();
      if (peekRef.current !== null && peekRef.current !== id) setPeek(null);
      if (peekRef.current === id || pinnedRef.current.includes(id) || quiet.current.has(id)) return;
      pending.current = id;
      timer.current = setTimeout(() => {
        timer.current = undefined;
        pending.current = null;
        if (over.current === id && !pinnedRef.current.includes(id) && !quiet.current.has(id)) setPeek(id);
      }, restMs);
    },
    [restMs],
  );

  const toggle = useCallback((id: K) => {
    if (pending.current === id) clear();
    if (over.current === id) quiet.current.add(id);
    if (peekRef.current === id) setPeek(null);
    const list = pinnedRef.current;
    setPinned(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }, []);

  const stateOf = (id: K): SystemCardState => (pinned.includes(id) ? "pinned" : peek === id ? "peek" : "rest");

  return { stateOf, head, toggle, pinned };
}
