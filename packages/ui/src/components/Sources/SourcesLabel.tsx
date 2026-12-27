import s from "./Sources.module.css";

export type SourcesLabelProps = { className?: string };

/**
 * The Sources label as plain text, for a page's HTML before (or without) script: LiveMark's empty track and "Timetable",
 * with no button because it would do nothing. It draws the 12px track itself, so a page's first script carries no more
 * than this.
 */
export function SourcesLabel({ className }: SourcesLabelProps) {
  return (
    <span className={className ? `${s.label} ${className}` : s.label}>
      <svg className={s.track} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M0 0h12v2H0zM0 10h12v2H0z" /></svg>
      Timetable
    </span>
  );
}
