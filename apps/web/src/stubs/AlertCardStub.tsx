import { IconStub } from "./IconStub";
import s from "./AlertCardStub.module.css";

// Stub for @caltrip/ui AlertCard (docs/kit.md › Content).
export type AlertCardStubProps = {
  severity: "minor" | "major" | "planned" | "info";
  title: string;
  body: string;
  impact?: string;
  affectsYou?: boolean;
  href?: string;
  /** Not in the kit spec: a small dated line ("Through Dec 31", "Jan 1, 2027"). */
  when?: string;
};
const WORD = { minor: "Minor delay", major: "Major disruption", planned: "Planned", info: "Notice" } as const;

export function AlertCardStub(p: AlertCardStubProps) {
  const inner = (
    <>
      <span className={`${s.mark} ${s[p.severity]}`} aria-hidden="true" />
      <span className={s.text}>
        <span className={s.eyebrow}>{p.affectsYou ? "Your route · " : ""}{WORD[p.severity]}{p.when ? ` · ${p.when}` : ""}</span>
        <span className={s.title}>{p.title}</span>
        <span className={s.body}>{p.body}</span>
        {p.impact ? <span className={s.impact}><span className={s.impactLabel}>What it means for you</span> {p.impact}</span> : null}
      </span>
      {p.href ? <IconStub name="chevron-right" size={20} className={s.chev} /> : null}
    </>
  );
  return p.href ? <a href={p.href} className={s.root}>{inner}</a> : <article className={s.root}>{inner}</article>;
}
