import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./StatusStrip.module.css";

export type RouteStatus = "ok" | "minor" | "major" | "planned";
export type StatusStripProps = {
  /** Colours the square; the headline carries the words. */
  status: RouteStatus;
  /** "Your route: 1 minor delay" or "Your route: running normally". */
  headline: string;
  /** Second line about the rest of the line: "Elsewhere: construction at San Jose Diridon through December. Not on this trip." */
  elsewhere?: string;
  /** Alerts page. */
  href: string;
  className?: string;
};

/** One-line route status that links to Alerts: a status square, "Your route: 1 minor delay", and a line about elsewhere. */
export function StatusStrip({ status, headline, elsewhere, href, className }: StatusStripProps) {
  return (
    <a href={href} className={cx(s.root, className)}>
      <span className={cx(s.mark, s[status])} aria-hidden="true" />
      <span className={s.text}>
        <span className={s.headline}>{headline}</span>
        {elsewhere ? <span className={s.elsewhere}>{elsewhere}</span> : null}
      </span>
      <span className={s.chevron}><Icon name="chevron-right" size={20} /></span>
    </a>
  );
}
