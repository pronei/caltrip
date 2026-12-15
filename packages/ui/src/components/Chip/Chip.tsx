import type { CSSProperties } from "react";
import { cx } from "../../lib/format";
import s from "./Chip.module.css";

export type ChipProps = {
  /** The words on the chip: "Green", "Larkspur", "Delays". */
  label: string;
  /** The accessible name, where it is longer than the label ("BART Green line, shown"). Begin it with the label's words. A count is appended: "Green line, 3". */
  name?: string;
  /** A line's own colour: a 14px dot, cased in ink, leads the chip. Leave it out for a filter. */
  color?: string;
  /** A count after the label, in the mono face. */
  count?: number | string;
  /** Given, the chip is a toggle with `aria-pressed`: pressed has an ink border, the dot filled and a check; not pressed is dashed with a hollow dot. Left out, it is a plain action chip with no `aria-pressed`. */
  pressed?: boolean;
  /** Dashed on `surface-2`, `ink-3` words, the dot faded; it cannot be pressed. */
  disabled?: boolean;
  onPress?: () => void;
  className?: string;
};

/**
 * One small control for two jobs: a line's chip, led by the line's own colour as a dot, or a filter with an optional count.
 * As a toggle, pressed is said by `aria-pressed` and shown by shape (an ink border, a filled dot, a check), never by hue,
 * and no word ever sits on a line's colour.
 */
export function Chip({ label, name, color, count, pressed, disabled = false, onPress, className }: ChipProps) {
  const hasCount = count !== undefined && count !== null && String(count) !== "";
  const accessible = name !== undefined || hasCount ? `${name ?? label}${hasCount ? `, ${count}` : ""}` : undefined;
  const toggle = pressed !== undefined;
  return (
    <button
      type="button"
      className={cx(s.root, color !== undefined && s.withDot, toggle && (pressed ? s.pressed : s.unpressed), "ct-motion", className)}
      aria-pressed={toggle ? pressed : undefined}
      aria-label={accessible}
      disabled={disabled}
      style={color !== undefined ? ({ "--ct-chip-dot": color } as CSSProperties) : undefined}
      onClick={() => {
        if (!disabled) onPress?.();
      }}
    >
      {color !== undefined ? <span className={s.dot} data-part="dot" aria-hidden="true" /> : null}
      <span className={s.label}>{label}</span>
      {hasCount ? <span className={s.count} data-part="count">{count}</span> : null}
      {toggle && pressed ? (
        <svg className={s.check} data-part="check" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
          <path d="M3 8.5l3.2 3L13 4.5" />
        </svg>
      ) : null}
    </button>
  );
}
