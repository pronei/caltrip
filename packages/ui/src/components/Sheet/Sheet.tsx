import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./Sheet.module.css";

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** Heading at the top of the sheet; also its accessible name. */
  title?: string;
  /** Accessible name when there is no visible title. */
  label?: string;
  /** peek (a strip over the map), half, or full (modal: aria-modal, focus moves in). */
  height?: "peek" | "half" | "full";
  /** `bottom` on phones; `right` renders the same content as a desktop side panel. */
  side?: "bottom" | "right";
  /** `fixed` to the viewport (default) or `absolute` inside a positioned parent such as the map. */
  position?: "fixed" | "absolute";
  children?: ReactNode;
  className?: string;
};

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

/** The Platform: a bottom sheet that opens like train doors, or a side panel on desktop. */
export function Sheet({ open, onClose, title, label, height = "half", side = "bottom", position = "fixed", children, className }: SheetProps) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const wasOpen = useRef(open);
  const returnTo = useRef<HTMLElement | null>(null);
  const modal = height === "full" && side === "bottom";
  const body = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);

  // When the content overflows, the body joins the tab order so keyboard users can scroll it.
  useEffect(() => {
    const el = body.current;
    if (!open || !el || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    check();
    return () => ro.disconnect();
  }, [open, children]);

  // Focus moves in when the sheet opens (and on first render only if it is modal, so a peek sheet on page load never steals focus); it returns on close.
  useEffect(() => {
    const opening = open && (!wasOpen.current || (modal && returnTo.current === null));
    if (opening) {
      returnTo.current = document.activeElement as HTMLElement | null;
      const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? ref.current)?.focus();
    }
    if (!open && wasOpen.current) {
      returnTo.current?.focus?.();
      returnTo.current = null;
    }
    wasOpen.current = open;
  }, [open, modal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const inside = ref.current?.contains(document.activeElement);
      if (e.key === "Escape" && inside) onClose();
      // A modal sheet keeps Tab inside itself.
      if (e.key === "Tab" && modal && inside && ref.current) {
        const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, modal, onClose]);

  if (!open) return null;
  return (
    <section
      ref={ref}
      role="dialog"
      aria-modal={modal || undefined}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      tabIndex={-1}
      className={cx(s.root, s[side], side === "bottom" && s[height], s[position], "ct-motion", className)}
    >
      {side === "bottom" ? <span className={s.handle} aria-hidden="true" /> : null}
      <header className={s.header}>
        {title ? <h2 id={titleId} className={s.title}>{title}</h2> : <span />}
        <button type="button" className={s.close} aria-label="Close" onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
      </header>
      <div ref={body} className={s.body} tabIndex={scrolls ? 0 : undefined}>{children}</div>
    </section>
  );
}
