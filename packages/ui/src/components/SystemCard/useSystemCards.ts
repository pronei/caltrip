import { useCallback, useRef, useState } from "react";
import type { SystemCardState } from "./SystemCard";

/**
 * The state of a list of SystemCards: which are open. A press on a head (a click, Enter, Space or a tap) opens that
 * card or closes it; several can be open. Nothing opens by pointing at a head (the owner's review, 2026-12-15: the
 * hover peek is gone), so there is no timer, no Escape listener and nothing to undo on unmount.
 */
export function useSystemCards<K extends string>(): {
  stateOf(id: K): SystemCardState;
  toggle(id: K): void;
  open: readonly K[];
} {
  const [open, setOpenState] = useState<readonly K[]>([]);
  // A ref mirrors the state so two presses in one render both count.
  const openRef = useRef<readonly K[]>(open);

  const toggle = useCallback((id: K) => {
    const list = openRef.current;
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    openRef.current = next;
    setOpenState(next);
  }, []);

  const stateOf = (id: K): SystemCardState => (open.includes(id) ? "open" : "rest");

  return { stateOf, toggle, open };
}
