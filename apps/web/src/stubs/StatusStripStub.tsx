import { IconStub } from "./IconStub";
import s from "./StatusStripStub.module.css";
// Stub for @caltrip/ui StatusStrip (docs/kit.md › Content): one-line route status that links to Alerts.
export type StatusStripStubProps = { status: "ok" | "minor" | "major" | "planned"; headline: string; elsewhere?: string; href: string };

export function StatusStripStub({ status, headline, elsewhere, href }: StatusStripStubProps) {
  return (
    <a className={s.root} href={href}>
      <span className={`${s.mark} ${s[status]}`} aria-hidden="true" />
      <span className={s.text}>
        <span className={s.headline}>{headline}</span>
        {elsewhere ? <span className={s.elsewhere}>{elsewhere}</span> : null}
      </span>
      <IconStub name="chevron-right" size={20} className={s.chev} />
    </a>
  );
}
