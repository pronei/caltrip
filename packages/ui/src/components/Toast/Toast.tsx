import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../Icon/Icon";
import { cx } from "../../lib/format";
import { usePresence } from "../../lib/motion";
import s from "./Toast.module.css";

export type ToastMessage = {
  /** One line: "Reminder set for 6:10 PM". */
  message: string;
  icon?: IconName;
  /** One optional action: "Undo". */
  action?: { label: string; onClick: () => void };
};
export type ToastProps = {
  /** The toast to show, or null. A new object replaces the current one (a queue of one) and restarts the timer. */
  toast: ToastMessage | null;
  /** Called after `durationMs`, on the dismiss button, or after the action. */
  onDismiss: () => void;
  /** Default 6000. The timer pauses while the pointer or focus is on the toast. */
  durationMs?: number;
  /** `fixed` above the TabBar (default) or `static` in place. */
  position?: "fixed" | "static";
  className?: string;
};

/** A one-line confirmation that slides up above the TabBar for six seconds: icon, message, optional action, dismiss. */
export function Toast({ toast, onDismiss, durationMs = 6000, position = "fixed", className }: ToastProps) {
  const [paused, setPaused] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const presence = usePresence(toast !== null);
  const leaving = toast === null && presence.leaving;
  // While leaving, keep drawing the last message there was.
  const last = useRef(toast);
  if (toast) last.current = toast;
  const shown = toast ?? (presence.leaving ? last.current : null);

  const el = useRef<HTMLDivElement>(null);
  // A leaving surface takes no taps or focus. Set imperatively: React 18 and 19 treat the `inert` prop differently.
  useEffect(() => {
    el.current?.toggleAttribute("inert", leaving);
  }, [leaving, shown?.message]);

  useEffect(() => {
    if (!toast || paused) return;
    const t = setTimeout(() => dismiss.current(), durationMs);
    return () => clearTimeout(t);
  }, [toast, paused, durationMs]);

  // The status region is always in the DOM so screen readers announce each new message.
  return (
    <div className={cx(s.region, s[position], className)} role="status">
      {shown ? (
        <div
          key={shown.message}
          ref={el}
          className={cx(s.toast, "ct-motion", toast ? "ct-arrive" : "ct-depart")}
          onAnimationEnd={(e) => { if (!toast && e.target === e.currentTarget) presence.done(); }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          {shown.icon ? <Icon name={shown.icon} size={20} className={s.icon} /> : null}
          <span className={s.message}>{shown.message}</span>
          {shown.action ? (
            <button type="button" className={s.action} onClick={() => { shown.action!.onClick(); onDismiss(); }}>{shown.action.label}</button>
          ) : null}
          <button type="button" className={s.dismiss} aria-label="Dismiss" onClick={onDismiss}>
            <Icon name="close" size={20} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
