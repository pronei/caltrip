import { cx } from "../../lib/format";
import s from "./LogoWell.module.css";

export type LogoWellProps = {
  /** Short name until the agency supplies a mark: VTA, ACE, CAP COR, HWY 17. */
  abbr: string;
  /** A mark the agency has supplied for this use. Never draw an agency logo in code. */
  src?: string;
  /** Alt text for `src`. Leave empty (default) when the agency name is written beside the well. */
  alt?: string;
  className?: string;
};

/** A 36×28 dashed well holding a connecting agency's abbreviation, or a mark the agency has supplied. */
export function LogoWell({ abbr, src, alt = "", className }: LogoWellProps) {
  return (
    <span className={cx(s.root, src && s.hasImage, className)} aria-hidden={src && alt ? undefined : true}>
      {src ? <img className={s.img} src={src} alt={alt} /> : <span className={s.abbr}>{abbr}</span>}
    </span>
  );
}
