import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import { cx } from "../../lib/format";
import s from "./SegmentedControl.module.css";

type Common = {
  /** Names the group for assistive tech: "Map tier", "Schedule". */
  label: string;
  className?: string;
};
export type SegmentedTabsProps = Common & {
  /** Buttons in a tablist; arrow keys move between them. */
  items: { id: string; label: string; controls?: string }[];
  value: string;
  onChange: (id: string) => void;
  /**
   * Every tab out of the tab order (tabIndex -1), for a copy of a choice inside something hidden from assistive tech
   * (aria-hidden) whose real, focusable choice is elsewhere: the pointer still uses it, the keyboard uses the other.
   */
  pointerOnly?: boolean;
};
export type SegmentedLinksProps = Common & {
  /**
   * Links in a nav; the active one gets aria-current="page". A `disabled` link is dimmed and goes nowhere, but keeps its
   * href and its place in the tab order with aria-disabled="true"; `describedBy` is the id of an element the caller
   * renders that says why, and becomes its aria-describedby.
   */
  items: { label: string; href: string; disabled?: boolean; describedBy?: string }[];
  /** Index of the current page's item, or -1 when none is (the live map, once the rider has moved it). A disabled item is never current. */
  active: number;
};
export type SegmentedControlProps = SegmentedTabsProps | SegmentedLinksProps;

/** A row of two to four equal options on a sunken track, the selected one raised; as tabs (buttons) or as page links. */
export function SegmentedControl(props: SegmentedControlProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const n = props.items.length;
  const isTabs = "value" in props;
  const index = isTabs
    ? Math.max(0, props.items.findIndex((i) => (i as { id: string }).id === props.value))
    : props.items[props.active]?.disabled ? -1 : props.active;
  // Links can have no current item (none chosen, or the chosen one disabled): no thumb, and no aria-current. Tabs always have one.
  const selected = index >= 0 && index < n;
  const style = { "--ct-seg-n": n, ...(selected && { "--ct-seg-i": index }) } as CSSProperties;
  const thumb = selected ? <span className={cx(s.thumb, "ct-motion")} aria-hidden="true" /> : null;

  if (isTabs) {
    const { items, value, onChange, label, className, pointerOnly } = props;
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const jump = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
      if (!step && jump < 0) return;
      e.preventDefault();
      const next = jump >= 0 ? jump : (index + step + n) % n;
      onChange(items[next].id);
      refs.current[next]?.focus();
    };
    return (
      <div className={cx(s.root, className)} style={style} role="tablist" aria-label={label} onKeyDown={onKey}>
        {thumb}
        {items.map((it, i) => (
          <button
            key={it.id}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="tab"
            className={s.item}
            aria-selected={it.id === value}
            aria-controls={it.controls}
            tabIndex={it.id === value && !pointerOnly ? 0 : -1}
            onClick={() => onChange(it.id)}
          >
            {it.label}
          </button>
        ))}
      </div>
    );
  }
  const { items, label, className } = props;
  return (
    <nav className={cx(s.root, className)} style={style} aria-label={label}>
      {thumb}
      {items.map((it, i) => (
        <a
          key={it.href}
          href={it.href}
          className={s.item}
          aria-current={i === index ? "page" : undefined}
          aria-disabled={it.disabled ? true : undefined}
          aria-describedby={it.describedBy}
          onClick={it.disabled ? (e) => e.preventDefault() : undefined}
        >
          {it.label}
        </a>
      ))}
    </nav>
  );
}
