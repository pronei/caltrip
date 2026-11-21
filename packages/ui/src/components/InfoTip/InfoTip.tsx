import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { cx } from "../../lib/format";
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

/** Hover and focus open the panel only where there is a precise pointer that can hover (a mouse or trackpad). */
const FINE = "(hover: hover) and (pointer: fine)";
/** How far the panel keeps from the viewport's edges, px. */
const MARGIN = 8;
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Open = false | "hover" | "pinned";

/**
 * An info button that opens a small panel explaining what is on screen. A click, a tap or Enter toggles it; Escape
 * (wherever focus is) and a click outside close it. Where the pointer is a mouse it also opens on hover, and on keyboard focus, after a
 * short delay. It never traps focus and never opens on its own.
 */
export function InfoTip({ label, children, title, align = "start", delay = 350, className }: InfoTipProps) {
  const id = useId();
  const panelId = `${id}-panel`;
  const [open, setOpenState] = useState<Open>(false);
  const [place, setPlace] = useState<{ shift: number; above: boolean }>({ shift: 0, above: false });
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const openRef = useRef<Open>(false);
  openRef.current = open;
  const setOpen = (next: Open | ((o: Open) => Open)) => {
    const value = typeof next === "function" ? next(openRef.current) : next;
    openRef.current = value;
    setOpenState(value);
  };

  const clear = () => clearTimeout(timer.current);
  const fine = () => typeof matchMedia !== "undefined" && matchMedia(FINE).matches;
  const focusInside = () => Boolean(root.current?.contains(document.activeElement));

  /** Closes, and puts focus back on the button if it was in the panel (never takes it from somewhere else). */
  const close = useCallback((restore: boolean) => {
    clear();
    const inPanel = Boolean(panel.current?.contains(document.activeElement));
    setOpen(false);
    if (restore && inPanel) button.current?.focus();
  }, []);

  // Escape and a click (or tap) outside close the panel while it is open. The listeners stay for the tip's life and
  // read the open state when they fire: attached only on opening, a press straight after it (before the effect ran)
  // would be missed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !openRef.current) return;
      // Escape closes the panel wherever focus is, a hover-opened one too: content shown on hover must be dismissible
      // without moving the pointer (WCAG 1.4.13).
      e.stopPropagation();
      clear();
      setOpen(false);
      if (focusInside()) button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (openRef.current && root.current && !root.current.contains(e.target as Node)) close(true);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [close]);

  useEffect(() => clear, []);

  // Keep the panel inside the viewport: move it sideways, and above the button when there is no room below.
  useIsoLayoutEffect(() => {
    if (!open || !panel.current || !button.current) return;
    const p = panel.current.getBoundingClientRect();
    const b = button.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || innerWidth;
    const left = p.left - place.shift;
    const right = left + p.width;
    const shift = right > vw - MARGIN ? Math.max(MARGIN - left, vw - MARGIN - right) : left < MARGIN ? MARGIN - left : 0;
    const above = b.bottom + p.height + MARGIN > innerHeight && b.top - p.height - MARGIN > 0;
    if (shift !== place.shift || above !== place.above) setPlace({ shift, above });
  }, [open]);

  const later = (fn: () => void) => {
    clear();
    timer.current = setTimeout(fn, delay);
  };
  const onEnter = () => {
    if (!fine() || openRef.current) return clear();
    later(() => setOpen((o) => o || "hover"));
  };
  const onLeave = () => {
    if (openRef.current !== "hover" && openRef.current !== false) return;
    clear();
    // Moving from the button into the panel crosses a gap; a short grace keeps it open.
    timer.current = setTimeout(() => { if (openRef.current === "hover" && !focusInside()) setOpen(false); }, 200);
  };
  const onFocus = () => {
    if (!fine() || openRef.current) return;
    later(() => setOpen((o) => o || "hover"));
  };
  const onBlur = () => {
    // Focus moving into the panel (a link in it) keeps it open; leaving the tip closes a hover-opened panel.
    setTimeout(() => {
      if (!focusInside() && openRef.current === "hover") (clear(), setOpen(false));
      if (!focusInside() && openRef.current === false) clear();
    }, 0);
  };
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    clear();
    // Enter or Space (a click with no pointer, detail 0) toggles what the reader hears: an open panel closes, however it
    // opened. A pointer click on a panel that hover or focus opened pins it; on a pinned one, closes it.
    const keyboard = e.detail === 0;
    setOpen((o) => (keyboard ? (o ? false : "pinned") : o === "pinned" ? false : "pinned"));
  };

  return (
    <span ref={root} className={cx(s.root, className)} onPointerEnter={onEnter} onPointerLeave={onLeave} onBlurCapture={onBlur}>
      <button
        ref={button}
        type="button"
        className={s.button}
        aria-label={label}
        aria-expanded={Boolean(open)}
        aria-controls={panelId}
        onClick={onClick}
        onFocus={onFocus}
      >
        <svg className={s.glyph} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
          <circle cx="10" cy="10" r="8.1" />
          <path d="M10 9v5" />
          <circle className={s.dot} cx="10" cy="6.2" r="1.1" />
        </svg>
      </button>
      <div
        ref={panel}
        id={panelId}
        role="group"
        aria-label={title ?? label}
        hidden={!open}
        className={cx(s.panel, s[align], place.above && s.above, open && "ct-fade")}
        style={place.shift ? ({ "--ct-tip-shift": `${place.shift}px` } as CSSProperties) : undefined}
      >
        {title ? <p className={s.title}>{title}</p> : null}
        <div className={s.body}>{children}</div>
      </div>
    </span>
  );
}
