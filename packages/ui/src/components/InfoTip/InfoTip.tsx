import type { ReactNode } from "react";
import { cx } from "../../lib/format";
import { usePopover } from "../../lib/popover";
import s from "./InfoTip.module.css";

export type InfoTipProps = {
  /** The button's accessible name, which says what the panel explains: "What the marks on the line mean". */
  label: string;
  /** What the panel shows: words first, a key or a short list if it helps. */
  children?: ReactNode;
  /** A short heading at the top of the panel. */
  title?: string;
  /** Which edge of the button the panel lines up with. It moves inwards if it would leave the viewport. */
  align?: "start" | "end";
  /** Milliseconds a fine pointer rests on the button (or the keyboard focuses it) before the panel opens. Default 350. */
  delay?: number;
  className?: string;
};

/**
 * An info button that opens a small panel explaining what is on screen. A click, a tap or Enter toggles it; Escape
 * (wherever focus is) and a click outside close it. Where the pointer is a mouse it also opens on hover, and on keyboard focus, after a
 * short delay. It never traps focus and never opens on its own.
 */
export function InfoTip({ label, children, title, align = "start", delay, className }: InfoTipProps) {
  const pop = usePopover(delay);
  return (
    <span {...pop.rootProps} className={cx(s.root, className)}>
      <button {...pop.buttonProps} className={s.button} aria-label={label}>
        <svg className={s.glyph} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
          <circle cx="10" cy="10" r="8.1" />
          <path d="M10 9v5" />
          <circle className={s.dot} cx="10" cy="6.2" r="1.1" />
        </svg>
      </button>
      <div {...pop.panelProps} aria-label={title ?? label} className={cx(s.panel, s[align], pop.above && s.above, pop.open && "ct-fade")}>
        {title ? <p className={s.title}>{title}</p> : null}
        <div className={s.body}>{children}</div>
      </div>
    </span>
  );
}
