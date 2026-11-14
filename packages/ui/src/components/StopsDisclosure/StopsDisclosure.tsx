import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../Icon/Icon";
import { TimeDisplay } from "../TimeDisplay/TimeDisplay";
import { cx } from "../../lib/format";
import { usePresence } from "../../lib/motion";
import s from "./StopsDisclosure.module.css";

export type StopsDisclosureStop = { name: string; time: string; isYours?: boolean };
export type StopsDisclosureProps = {
  /** Ride time, origin to the rider's stop. */
  durationMinutes: number;
  /** Stops after the origin, in order; mark the rider's stop with `isYours` (usually the last). */
  stops: StopsDisclosureStop[];
  defaultOpen?: boolean;
  className?: string;
};

/** "39 min · 6 stops" as a button that opens the list of stops with times, ending at the rider's stop. */
export function StopsDisclosure({ durationMinutes, stops, defaultOpen = false, className }: StopsDisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  const { present, leaving, done } = usePresence(open);
  const list = useRef<HTMLOListElement>(null);
  // A leaving surface takes no taps or focus. Set imperatively: React 18 and 19 treat the `inert` prop differently.
  useEffect(() => {
    list.current?.toggleAttribute("inert", leaving);
  }, [leaving]);
  const between = stops.filter((st) => !st.isYours).length;
  return (
    <div className={cx(s.root, open && s.open, "ct-motion", className)}>
      <button type="button" className={s.toggle} aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        <span>{durationMinutes} min · {between} {between === 1 ? "stop" : "stops"}</span>
        <span className={s.chevron}><Icon name="chevron-down" size={20} /></span>
      </button>
      <ol id={listId} ref={list} className={cx(s.list, leaving ? "ct-depart" : "ct-fade")} hidden={!present} onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) done(); }}>
        {stops.map((st) => (
          <li key={st.name} className={cx(s.stop, st.isYours && s.yours)}>
            <span className={s.dot} aria-hidden="true" />
            <span className={s.name}>
              {st.name}
              {st.isYours ? <span className={s.yoursLabel}>your stop</span> : null}
            </span>
            <TimeDisplay time={st.time} muted={!st.isYours} />
          </li>
        ))}
      </ol>
    </div>
  );
}
