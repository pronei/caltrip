import { RouteMark } from "../RouteMark/RouteMark";
import { cx } from "../../lib/format";
import s from "./HeritageLine.module.css";

export type HeritageLineProps = {
  /** Override the line. Only sourced facts; no quotations until their source is confirmed. */
  text?: string;
  /** The 31-tick route mark above the line. Default true. */
  showMark?: boolean;
  className?: string;
};

// Caltrain's own claim, attributed (caltrain.com news, 2024-01-16; docs/facts.md).
const DEFAULT = "Caltrain describes its line as the oldest continually operating rail system west of the Mississippi, serving the region since 1863.";

/** One quiet line of lineage for footers, under the route mark. */
export function HeritageLine({ text = DEFAULT, showMark = true, className }: HeritageLineProps) {
  return (
    <div className={cx(s.root, className)}>
      {showMark ? <RouteMark className={s.mark} /> : null}
      <p className={cx(s.text, "ct-text-small")}>{text}</p>
    </div>
  );
}
