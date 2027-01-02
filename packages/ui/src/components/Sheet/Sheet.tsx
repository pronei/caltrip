import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import { tick, usePresence } from "../../lib/motion";
import s from "./Sheet.module.css";

export type SheetHeight = "peek" | "half" | "full";

export type SheetProps = {
  open: boolean;
  /** Required unless `persistent`: the Close button, Escape, and the parent setting `open` to false. */
  onClose?: () => void;
  /**
   * The live map's sheet: always there, never closed. Renders a labelled region instead of a dialog, with no Close
   * button; Escape does nothing and focus is never moved. Everywhere else the sheet stays a dismissable dialog.
   */
  persistent?: boolean;
  /** Heading at the top of the sheet; also its accessible name. */
  title?: string;
  /** A line under the title that stays in view while the body scrolls: a count, a date, a status. */
  subtitle?: ReactNode;
  /** Accessible name when there is no visible title. */
  label?: string;
  /**
   * peek (a strip over the map), half, or full (modal: aria-modal, focus moves in; a persistent sheet's full is not
   * modal and reaches to 72px below the top). Peek is `--ct-sheet-peek` tall, 148px unless set. A persistent bottom
   * sheet moves between the three with Doors (none under reduced motion).
   */
  height?: SheetHeight;
  /**
   * Lets the rider resize a bottom sheet: the grab handle becomes a button. It switches between peek and half, or, on a
   * persistent sheet, steps peek → half → full → peek; there, focus moving below the fold at half also asks for full.
   */
  onHeightChange?: (height: SheetHeight) => void;
  /**
   * A persistent bottom sheet's two lines at peek: with `onHeightChange`, the header becomes one button holding them that
   * opens the sheet to half. Phrasing content only (text, spans, images; no links, buttons, headings or blocks), since it
   * sits inside that button. A falsy glance (`false`, `""`, `null`) is none: the handle and the header show instead.
   */
  glance?: ReactNode;
  /** `bottom` on phones; `right` renders the same content as a desktop side panel; `auto` is bottom below 900px and right from 900px. */
  side?: "bottom" | "right" | "auto";
  /** `fixed` to the viewport (default) or `absolute` inside a positioned parent such as the map. */
  position?: "fixed" | "absolute";
  /**
   * Modal at any side and height: a scrim covers the page, which is inert and doesn't scroll while the sheet is open, and
   * Tab stays inside. A press on the scrim closes it, as Close and Escape do. Not for a `persistent` sheet.
   */
  scrim?: boolean;
  /** The side panel's width: `pane` is 400px (default), `wide` 480px. */
  size?: "pane" | "wide";
  children?: ReactNode;
  className?: string;
};

// A persistent sheet's handle steps through three heights, its name saying the next step; any other sheet's toggles two.
const NEXT: Record<SheetHeight, SheetHeight> = { peek: "half", half: "full", full: "peek" };
/** The handle's name at each height, saying where it goes next. */
const STEP: Record<SheetHeight, string> = { peek: "Show more of the sheet", half: "Show the whole sheet", full: "Show less of the sheet" };

/** Focus that came from the keyboard. An engine without `:focus-visible` counts as keyboard. */
function byKeyboard(el: Element) {
  try { return el.matches(":focus-visible"); } catch { return true; }
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

/**
 * Makes everything on the page but `keep` and what holds it inert, and returns what undoes it. What was inert already is
 * left alone, then and after. The attribute is set by hand: React 18 and 19 treat the `inert` prop differently.
 */
function coverPage(keep: Element): () => void {
  const covered: Element[] = [];
  for (let el: Element | null = keep; el && el !== document.body; el = el.parentElement) {
    for (const x of el.parentElement?.children ?? []) {
      if (x === el || x.hasAttribute("inert") || x.hasAttribute("data-sheet-scrim")) continue;
      x.setAttribute("inert", "");
      covered.push(x);
    }
  }
  return () => covered.forEach((x) => x.removeAttribute("inert"));
}

/** Stops the page scrolling behind a scrim without moving it: where its scrollbar took room, the room stays. */
function holdScroll(): () => void {
  const { style, clientWidth } = document.documentElement;
  const was = [style.overflow, style.scrollbarGutter] as const;
  if (innerWidth > clientWidth) style.scrollbarGutter = "stable";
  style.overflow = "hidden";
  return () => { [style.overflow, style.scrollbarGutter] = was; };
}

/** The Platform: a bottom sheet that opens like train doors, or a side panel on desktop. */
export function Sheet({ open, onClose, persistent = false, title, subtitle, label, height = "half", onHeightChange, glance, side = "bottom", position = "fixed", scrim = false, size = "pane", children, className }: SheetProps) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const wasOpen = useRef(open);
  const returnTo = useRef<HTMLElement | null>(null);
  const covers = scrim && !persistent;
  const modal = covers || (!persistent && height === "full" && side === "bottom");
  const body = useRef<HTMLDivElement>(null);
  /** The handle's button, or at peek the glance's that stands in for it: both hidden where `auto` is the side pane. */
  const handle = useRef<HTMLButtonElement>(null);
  const [scrolls, setScrolls] = useState(false);
  const presence = usePresence(open);
  // The live map's sheet is never closed, so it never departs.
  const leaving = presence.leaving && !persistent;
  const present = open || leaving;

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

  // Before focus moves in, and undone before it goes back: a covered page can't take it.
  useEffect(() => {
    if (!open || !covers || !ref.current) return;
    const uncover = coverPage(ref.current), release = holdScroll();
    return () => { uncover(); release(); };
  }, [open, covers]);

  // Focus moves in when the sheet opens (and on first render only if it is modal, so a peek sheet on page load never steals focus); it returns on close.
  useEffect(() => {
    if (persistent) return;
    const opening = open && (!wasOpen.current || (modal && returnTo.current === null));
    if (open && !wasOpen.current) tick("land");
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
  }, [open, modal, persistent]);

  // A leaving sheet takes no taps or focus. Set imperatively: React 18 and 19 treat the `inert` prop differently.
  useEffect(() => {
    ref.current?.toggleAttribute("inert", leaving);
  }, [leaving, present]);

  useEffect(() => {
    if (!open || persistent) return;
    const onKey = (e: KeyboardEvent) => {
      const inside = ref.current?.contains(document.activeElement);
      // Over a scrim the sheet is all there is: its keys work even when what had focus inside it has gone.
      if (e.key === "Escape" && (inside || covers)) onClose?.();
      if (e.key === "Tab" && covers && !inside) { e.preventDefault(); (ref.current?.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current)?.focus(); }
      // A modal sheet keeps Tab inside itself.
      if (e.key === "Tab" && modal && inside && ref.current) {
        const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    // On the window, past the document, where a card open inside the sheet (lib/popover.ts) takes its own Escape and stops it.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, modal, covers, persistent, onClose]);

  if (!present) return null;
  const bottom = side !== "right";
  const expanded = height !== "peek";
  const stepped = persistent && bottom && !!onHeightChange;
  const glancing = stepped && height === "peek" && Boolean(glance);
  const next: SheetHeight = stepped ? NEXT[height] : expanded ? "peek" : "half";
  const resize = (to: SheetHeight) => { tick("land"); onHeightChange?.(to); };
  // At peek, keyboard focus entering the body (the body itself, or anything in it) opens the sheet to half: at peek the
  // body has little or no height, so whatever Tab reaches there can't be seen. At half, the keyboard reaching something
  // below the fold opens the sheet fully. Neither where `auto` is the side pane (its handle or glance is hidden), nor for
  // a click or tap. The fold is judged in the body's content, not on screen: a browser scrolls the focused element into
  // view before the focus event, so its place on screen says nothing by then. The body's height is a whole number of
  // pixels and a box's bottom is not: under a pixel past the fold is a sliver nobody could see, not something below it.
  const onFocus = (e: FocusEvent<Element>) => {
    const el = body.current;
    if (!stepped || height === "full" || !el || !handle.current) return;
    if (getComputedStyle(handle.current).display === "none" || !byKeyboard(e.target)) return;
    if (height === "peek") return onHeightChange?.("half");
    if (e.target === el) return;
    const bottomInContent = e.target.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
    if (bottomInContent > el.clientHeight + 1) onHeightChange?.("full");
  };
  const panel = (
    <section
      ref={ref}
      role={persistent ? undefined : "dialog"}
      aria-modal={modal || undefined}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      tabIndex={persistent ? undefined : -1}
      className={cx(s.root, s[side], bottom && s[height], s[position], size === "wide" && s.wide, persistent && s.persistent, glancing && s.glancing, "ct-motion", leaving ? "ct-depart" : "ct-arrive", className)}
      onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) presence.done(); }}
    >
      {glancing ? (
        <button ref={handle} type="button" className={s.glance} data-sheet-glance="" aria-expanded={false} onClick={() => resize("half")}>
          <span className={s.handle} aria-hidden="true" />
          {glance}
          <span className="ct-sr">. {STEP.peek}.</span>
        </button>
      ) : bottom && onHeightChange ? (
        <button
          ref={handle}
          type="button"
          className={s.handleButton}
          data-sheet-handle=""
          aria-expanded={expanded}
          aria-label={STEP[stepped ? height : expanded ? "full" : "peek"]}
          onClick={() => resize(next)}
        >
          <span className={s.handle} aria-hidden="true" />
        </button>
      ) : bottom ? (
        <span className={s.handle} aria-hidden="true" />
      ) : null}
      <header className={s.header}>
        <div className={s.titles}>
          {title ? <h2 id={titleId} className={s.title}>{title}</h2> : null}
          {subtitle ? <p className={s.subtitle}>{subtitle}</p> : null}
        </div>
        {persistent ? null : (
          <button type="button" className={s.close} aria-label="Close" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        )}
      </header>
      <div ref={body} className={s.body} tabIndex={scrolls ? 0 : undefined} onFocus={onFocus}>{children}</div>
    </section>
  );
  if (!covers) return panel;
  return (
    <>
      <div data-sheet-scrim="" aria-hidden="true" className={cx(s.scrim, s[position], "ct-motion", leaving ? "ct-depart" : "ct-arrive")} onClick={(e) => { if (!leaving && e.detail < 2) onClose?.(); /* the second click of a double click opened it; it doesn't close it */ }} />
      {panel}
    </>
  );
}
