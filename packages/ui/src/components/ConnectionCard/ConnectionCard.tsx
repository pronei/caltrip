import { Fragment, useEffect, useId, useRef, type CSSProperties } from "react";
import { Icon } from "../Icon/Icon";
import { LogoWell } from "../LogoWell/LogoWell";
import { cx, formatClock } from "../../lib/format";
import { usePresence } from "../../lib/motion";
import s from "./ConnectionCard.module.css";

export type ConnectionDirection = { to: string; times: string[] };
export type ConnectionCardProps = {
  /** The agency: "VTA", "Santa Cruz METRO". Used in the deep link's text, and in the LogoWell when there is no `abbr`. */
  agency: string;
  /** The LogoWell's text when it differs from `agency`: "HWY 17" for Santa Cruz METRO's Highway 17 Express, "CAP COR". */
  abbr?: string;
  /** A mark the agency supplied, if any. */
  logoSrc?: string;
  /** "VTA Light Rail · Green Line". */
  name: string;
  /** "Every 15 min · platforms by the north plaza". */
  summary: string;
  /** Next departures per direction, "HH:MM". */
  directions?: ConnectionDirection[];
  /** Fare or transfer note. */
  note?: string;
  /** Deep link to the agency's own page or trip planner. */
  href?: string;
  /** Text for the deep link. Default "More from <agency>". */
  linkLabel?: string;
  /** Controlled: the list keeps one card open at a time. */
  open: boolean;
  onToggle: () => void;
  /** Heading level for the card's button. Default 3. */
  headingLevel?: 2 | 3 | 4;
  className?: string;
};

/** Accordion card for one connecting service at a station: name and summary, then next departures, fare note and a link when open. */
export function ConnectionCard(props: ConnectionCardProps) {
  const { agency, abbr, logoSrc, name, summary, directions = [], note, href, linkLabel, open, onToggle, headingLevel = 3, className } = props;
  const panelId = useId();
  const { present, leaving, done } = usePresence(open);
  const panel = useRef<HTMLDivElement>(null);
  // A leaving surface takes no taps or focus. Set imperatively: React 18 and 19 treat the `inert` prop differently.
  useEffect(() => {
    panel.current?.toggleAttribute("inert", leaving);
  }, [leaving]);
  const H = `h${headingLevel}` as "h3";
  return (
    <div className={cx(s.root, open && s.open, "ct-motion", className)}>
      <H className={s.heading}>
        <button type="button" className={s.toggle} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          <LogoWell abbr={abbr ?? agency} src={logoSrc} />
          <span className={s.titles}>
            <span className={s.name}>{name}</span>
            <span className={s.summary}>{summary}</span>
          </span>
          <span className={s.chevron}><Icon name="chevron-down" size={20} /></span>
        </button>
      </H>
      <div id={panelId} ref={panel} className={cx(s.panel, leaving ? "ct-depart" : "ct-fade")} hidden={!present} onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) done(); }}>
        {directions.length ? (
          <ul className={s.directions}>
            {directions.map((d) => (
              <li key={d.to} className={s.direction}>
                <span className={s.to}>To {d.to}</span>
                <span className={s.times}>{d.times.map((t, i) => <Fragment key={i}>{i ? " · " : null}<span className={cx(s.time, "ct-arrive-solid ct-stagger")} style={{ "--i": i } as CSSProperties}>{formatClock(t).replace(/ (AM|PM)$/, "")}</span></Fragment>)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {note ? <p className={s.note}>{note}</p> : null}
        {href ? (
          <a className={s.link} href={href}>
            {linkLabel ?? `More from ${agency}`}
            <Icon name="arrow-right" size={16} />
          </a>
        ) : null}
      </div>
    </div>
  );
}
