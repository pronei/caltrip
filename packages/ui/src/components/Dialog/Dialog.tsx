import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "../../lib/format";
import { usePresence } from "../../lib/motion";
import s from "./Dialog.module.css";

export type DialogProps = {
  open: boolean;
  title: string;
  children?: ReactNode;
  /** Buttons, primary last. A destructive action is a secondary Button with plain words, never red. */
  actions?: ReactNode;
  /** Called when the dialog closes itself (Escape). Close it by setting `open` to false. */
  onClose?: () => void;
  /** `true` (default) opens with showModal(): centred, backdrop, the page inert. `false` renders it in place without taking focus. */
  modal?: boolean;
  className?: string;
};

/** A centred native <dialog> for a decision that blocks everything else: title, body and actions. */
export function Dialog({ open, title, children, actions, onClose, modal = true, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const returnTo = useRef<HTMLElement | null>(null);
  const closeCb = useRef(onClose);
  closeCb.current = onClose;
  const { present, leaving, done } = usePresence(open);

  // A leaving surface takes no taps or focus. Set imperatively: React 18 and 19 treat the `inert` prop differently.
  useEffect(() => {
    ref.current?.toggleAttribute("inert", leaving);
  }, [leaving]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      // Inline dialogs open without moving focus; show() would pull focus into them on render.
      if (modal) d.showModal(); else d.setAttribute("open", "");
    } else if (!present && d.open) {
      // Closed by prop: wait for Depart (or its safety timer) to finish, then close.
      d.close();
    }
  }, [open, present, modal]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      returnTo.current?.focus?.();
      returnTo.current = null;
      closeCb.current?.();
    };
    d.addEventListener("close", onDialogClose);
    return () => d.removeEventListener("close", onDialogClose);
  }, []);

  return (
    <dialog
      ref={ref}
      className={cx(s.root, !modal && s.inline, leaving ? "ct-depart" : "ct-arrive", className)}
      aria-labelledby={titleId}
      onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) done(); }}
    >
      <h2 id={titleId} className={s.title}>{title}</h2>
      {children ? <div className={s.body}>{children}</div> : null}
      {actions ? <div className={s.actions}>{actions}</div> : null}
    </dialog>
  );
}
