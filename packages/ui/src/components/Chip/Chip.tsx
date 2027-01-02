import type { CSSProperties, ReactNode } from "react";
import { cx } from "../../lib/format";
import s from "./Chip.module.css";

export type ChipProps = {
  /** The words on the chip: "Green", "Larkspur", "Delays". */
  label: string;
  /** The accessible name, where it is longer than the label ("BART Green line, shown"). Begin it with the label's words. A count and a detail are appended unless it says them already: "Green line, 3". */
  name?: string;
  /** A line's own colour: a 14px dot, cased in ink, leads the chip. Leave it out for a filter. */
  color?: string;
  /** A mark that leads the chip in place of the dot, e.g. a SystemTile at 24; `color` is then ignored. Hide it from a screen reader. */
  leading?: ReactNode;
  /** A count after the label, in the mono face. */
  count?: number | string;
  /** A few words after the count: "4 of 6 lines", "Not in this week's data". Part of the accessible name. */
  detail?: string;
  /** A glyph at the very end, after the check: a chevron where the chip opens something. Hidden from a screen reader, so say it in `name`. */
  trailing?: ReactNode;
  /** Given, the chip is a toggle with `aria-pressed`: pressed has an ink border, the dot filled and a check; not pressed is dashed with a hollow dot. Left out, it is a plain action chip with no `aria-pressed`. */
  pressed?: boolean;
  /** Dashed on `surface-2`, `ink-3` words, the dot faded; it cannot be pressed. */
  disabled?: boolean;
  onPress?: () => void;
  className?: string;
};

/** Whether an accessible name already says `part` as a whole: "50" is in "BART, 50 stations" and not in "150". */
const says = (name: string, part: string) => `, ${name}, `.replace(/[\s,]+/g, " ").includes(` ${part.replace(/[\s,]+/g, " ")} `);

/**
 * One small control for two jobs: a line's chip, led by the line's own colour as a dot, or a filter with an optional count.
 * As a toggle, pressed is said by `aria-pressed` and shown by shape (an ink border, a filled dot, a check), never by hue,
 * and no word ever sits on a line's colour.
 */
export function Chip({ label, name, color, leading, count, detail, trailing, pressed, disabled = false, onPress, className }: ChipProps) {
  const hasCount = count !== undefined && count !== null && String(count) !== "";
  const said = [hasCount ? String(count) : "", detail ?? ""].filter((part) => part && !says(name ?? label, part));
  const accessible = name !== undefined || said.length ? [name ?? label, ...said].join(", ") : undefined;
  const dot = color !== undefined && !leading;
  const toggle = pressed !== undefined;
  return (
    <button
      type="button"
      className={cx(s.root, dot && s.withDot, leading ? s.withLeading : undefined, trailing ? s.withTrailing : undefined, toggle && (pressed ? s.pressed : s.unpressed), "ct-motion", className)}
      aria-pressed={toggle ? pressed : undefined}
      aria-label={accessible}
      disabled={disabled}
      style={dot ? ({ "--ct-chip-dot": color } as CSSProperties) : undefined}
      onClick={() => {
        if (!disabled) onPress?.();
      }}
    >
      {leading}
      {dot ? <span className={s.dot} data-part="dot" aria-hidden="true" /> : null}
      <span className={s.label}>{label}</span>
      {/* The spaces show nowhere (the chip is a flex row): they keep its words apart where its text is read whole. */}
      {hasCount ? <>{" "}<span className={s.count} data-part="count">{count}</span></> : null}
      {detail ? <>{" "}<span className={s.detail} data-part="detail">{detail}</span></> : null}
      {toggle && pressed ? (
        <svg className={s.check} data-part="check" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
          <path d="M3 8.5l3.2 3L13 4.5" />
        </svg>
      ) : null}
      {trailing ? <span className={s.trailing} data-part="trailing" aria-hidden="true">{trailing}</span> : null}
    </button>
  );
}
