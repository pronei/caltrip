import type { ReactNode } from "react";
import { RouteMark } from "../RouteMark/RouteMark";
import { cx } from "../../lib/format";
import s from "./EmptyState.module.css";

export type EmptyStateProps = {
  /** "No trains for the next hour". */
  title: string;
  /** One line saying what happens next or what to do. */
  body?: string;
  /** Usually one Button. */
  action?: ReactNode;
  /** Heading level for the title. Default 2; 1 when the empty state is the whole screen (Now with no saved trip). */
  headingLevel?: 1 | 2 | 3 | 4;
  className?: string;
};

/** A quiet empty state: the route mark at 40%, a title, one line of body and an optional action. */
export function EmptyState({ title, body, action, headingLevel = 2, className }: EmptyStateProps) {
  const H = `h${headingLevel}` as "h2";
  return (
    <div className={cx(s.root, className)}>
      <RouteMark className={s.mark} />
      <H className={s.title}>{title}</H>
      {body ? <p className={s.body}>{body}</p> : null}
      {action ? <div className={s.action}>{action}</div> : null}
    </div>
  );
}
