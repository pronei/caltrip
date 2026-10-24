// Stubs of the kit's ConnectionCard and LogoWell (docs/kit.md › Content; thread/kit has the same props) until the kit
// merges; then import { ConnectionCard, LogoWell } from "@caltrip/ui". Controlled: the list keeps one card open.
import { useId } from "react";
import { formatClock, cx } from "../format";
import s from "./ConnectionCardStub.module.css";

export type ConnectionCardStubProps = {
  /** The LogoWell's word until the agency supplies a mark: VTA, ACE, CAP COR, HWY 17. */
  agency: string;
  /** The agency's own mark, once it supplies one. */
  logoSrc?: string;
  name: string;
  summary: string;
  /** Next departures per direction, "18:05" 24-hour. */
  directions?: { to: string; times: string[] }[];
  note?: string;
  href?: string;
  /** Link text for `href`. */
  linkLabel?: string;
  open: boolean;
  onToggle: () => void;
  headingLevel?: 2 | 3 | 4;
  className?: string;
};

/** A dashed well holding an agency's abbreviation, or the agency's own mark once it supplies one (`src`). */
export function LogoWellStub({ abbr, src, alt = "" }: { abbr: string; src?: string; alt?: string }) {
  if (src) return <img className={s.well} src={src} alt={alt} />;
  return (
    <span className={s.well} aria-hidden="true">
      {abbr}
    </span>
  );
}

export function ConnectionCardStub({ agency, logoSrc, name, summary, directions, note, href, linkLabel, open, onToggle, headingLevel = 3, className }: ConnectionCardStubProps) {
  const panel = `${useId()}-panel`;
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";
  const hasMore = Boolean(directions?.length || note || href);
  const head = (
    <>
      <LogoWellStub abbr={agency} src={logoSrc} />
      <span className={s.text}>
        <span className={s.name}>{name}</span>
        {summary ? <span className={s.summary}>{summary}</span> : null}
      </span>
    </>
  );
  return (
    <article className={cx(s.root, className)}>
      <Heading className={s.heading}>
        {hasMore ? (
          <button type="button" className={s.toggle} aria-expanded={open} aria-controls={panel} onClick={onToggle}>
            {head}
            <svg className={cx(s.chevron, open && s.open, "ct-motion")} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        ) : (
          <span className={s.toggle}>{head}</span>
        )}
      </Heading>
      {hasMore ? (
        <div id={panel} className={s.panel} hidden={!open}>
          {directions?.length ? (
            <ul className={s.directions}>
              {directions.map((d) => (
                <li key={d.to}>
                  <span className={s.to}>To {d.to}</span>
                  <span className={s.times}>{d.times.map(formatClock).join(" · ")}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {note ? <p className={s.note}>{note}</p> : null}
          {href ? (
            <a className={s.link} href={href} rel="noopener">
              {linkLabel ?? "Timetables and fares"}
            </a>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
