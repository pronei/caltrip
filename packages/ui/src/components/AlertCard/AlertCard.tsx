import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./AlertCard.module.css";

export type AlertSeverity = "minor" | "major" | "planned" | "info";
export type AlertCardProps = {
  severity: AlertSeverity;
  title: string;
  body: string;
  /** When it applies, as a short dated line under the title: "Through Dec 31, 2026", "Starts Jan 1, 2027". */
  when?: string;
  /** What it means for this rider: "Your fare goes from $8.50 to $9.00 on Jan 1". */
  impact?: string;
  /** The alert touches one of the rider's saved trips: adds "Your route" and sorts first. */
  affectsYou?: boolean;
  /** Opens the full alert; the whole card becomes one link with a chevron. */
  href?: string;
  /**
   * What the alert is about, in a word, when it isn't lateness: "Elevator", "Accessibility". Replaces the severity's
   * word ("Minor delay"), so an elevator outage isn't called a delay; the mark keeps the severity's colour.
   */
  label?: string;
  /** Heading level for the title inside the page outline. Default 3. */
  headingLevel?: 2 | 3 | 4;
  className?: string;
};

const WORD: Record<AlertSeverity, string> = { minor: "Minor delay", major: "Major disruption", planned: "Planned change", info: "Information" };

/** One service alert: a status mark with its severity in words, a title, the body and what it means for the rider. */
export function AlertCard({ severity, title, when, body, impact, affectsYou = false, href, label, headingLevel = 3, className }: AlertCardProps) {
  const H = `h${headingLevel}` as "h3";
  const content = (
    <>
      <span className={s.meta}>
        <span className={cx(s.mark, s[severity])} aria-hidden="true" />
        <span>{affectsYou ? <>Your route · </> : null}{label ?? WORD[severity]}</span>
      </span>
      <H className={s.title}>{title}</H>
      {when ? <span className={s.when}>{when}</span> : null}
      <span className={s.body}>{body}</span>
      {impact ? <span className={s.impact}><span className={s.impactLabel}>For you:</span> {impact}</span> : null}
      {href ? <span className={s.chevron}><Icon name="chevron-right" size={20} /></span> : null}
    </>
  );
  const cls = cx(s.root, affectsYou && s.yours, href && s.link, className);
  return href ? <a href={href} className={cls}>{content}</a> : <div className={cls}>{content}</div>;
}
