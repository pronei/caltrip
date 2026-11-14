import { cx } from "../../lib/format";
import { useRoll } from "../../lib/motion";
import { Icon } from "../Icon/Icon";
import s from "./DelayTag.module.css";

export type DelayTagProps = {
  /** Minutes late from the live feed. 0 (or less) means on time. */
  minutes?: number;
  /** Show "On time" explicitly. Implied by `minutes` of 0. */
  onTime?: boolean;
  /** Dense tables: on time shows the check glyph alone, with "On time" as hidden text. */
  compact?: boolean;
  className?: string;
};

/** How late a train is, as "+4" in late-ink, or a check with "On time" in green. Renders nothing without live data. */
export function DelayTag({ minutes, onTime, compact = false, className }: DelayTagProps) {
  const m = minutes === undefined ? undefined : Math.round(minutes);
  const late = m !== undefined && m > 0 && !onTime;
  // The figure slides 8px when the delay changes; it never rolls into or out of "On time".
  const ref = useRoll<HTMLSpanElement>(late ? m : undefined);
  if (onTime || m === 0 || (m !== undefined && m < 0)) {
    return (
      <span className={cx(s.root, s.onTime, className)}>
        <Icon name="check" size={16} />
        {compact ? <span className="ct-sr">On time</span> : "On time"}
      </span>
    );
  }
  if (m === undefined) return null;
  return (
    <span ref={ref} className={cx(s.root, s.late, className)}>
      +{m}<span className="ct-sr"> {m === 1 ? "minute" : "minutes"} late</span>
    </span>
  );
}
