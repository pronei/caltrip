import { useId } from "react";
import { IconStub } from "./IconStub";
import { LogoWellStub } from "./LogoWellStub";
import s from "./ConnectionCardStub.module.css";

// Stub for @caltrip/ui ConnectionCard (docs/kit.md › Content). Controlled: the list keeps one card open.
export type ConnectionCardStubProps = {
  agency: string;
  /** Not in the kit spec: the LogoWell abbreviation (VTA, ACE, CAP COR, HWY 17). */
  abbr: string;
  name: string;
  summary: string;
  directions?: { to: string; times: string[] }[];
  note?: string;
  href?: string;
  open: boolean;
  onToggle?: () => void;
};
const fmt = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")}`; };

export function ConnectionCardStub(p: ConnectionCardStubProps) {
  const id = useId();
  return (
    <div className={s.root}>
      <h3 className={s.h}>
        <button type="button" className={s.head} aria-expanded={p.open} aria-controls={id} onClick={p.onToggle}>
          <LogoWellStub abbr={p.abbr} />
          <span className={s.text}>
            <span className={s.name}>{p.name}</span>
            <span className={s.summary}>{p.summary}</span>
          </span>
          <IconStub name="chevron-down" size={20} className={`${s.chev} ${p.open ? s.open : ""}`} />
        </button>
      </h3>
      <div id={id} className={`${s.panel} ct-nojs-show`} hidden={!p.open}>
        {p.directions?.length ? (
          <ul className={s.dirs}>
            {p.directions.map((d) => (
              <li key={d.to}><span>To {d.to}</span> <span className={s.times}>{d.times.map(fmt).join(" · ")}</span></li>
            ))}
          </ul>
        ) : null}
        {p.note ? <p className={s.note}>{p.note}</p> : null}
        {p.href ? <a className={s.link} href={p.href} rel="external">{p.agency} schedules and fares <IconStub name="arrow-right" size={16} /></a> : null}
      </div>
    </div>
  );
}
