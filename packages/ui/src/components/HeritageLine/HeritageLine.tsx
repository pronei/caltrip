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

const DEFAULT = "The oldest continually operating railroad west of the Mississippi, since 1863.";

/** One quiet line of lineage for footers, under the route mark. */
export function HeritageLine({ text = DEFAULT, showMark = true, className }: HeritageLineProps) {
  return (
    <div className={cx(s.root, className)}>
      {showMark ? <RouteMark className={s.mark} /> : null}
      <p className={cx(s.text, "ct-text-small")}>{text}</p>
    </div>
  );
}
