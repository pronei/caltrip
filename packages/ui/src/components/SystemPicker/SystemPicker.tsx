import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Icon, KIND_ICON } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./SystemPicker.module.css";

export type SystemTileProps = {
  system: SystemKey;
  /** 32 (default) beside two lines of words or a heading; 28 in a chip. */
  size?: 28 | 32;
  className?: string;
};

/** A system's mark: its kind of vehicle on a tile in its colour. Decorative, so the system's name always sits beside it. */
export function SystemTile({ system, size = 32, className }: SystemTileProps) {
  return (
    <span className={cx(s.tile, s[system], size === 28 && s.small, className)} aria-hidden="true">
      <Icon name={KIND_ICON[system]} size={size === 28 ? 17 : 20} />
    </span>
  );
}

export type SystemPickerItem = {
  system: SystemKey;
  name: string;
  href: string;
  /** A line of facts under the name, in rows only: "6 lines · 50 stations". */
  note?: string;
};
export type SystemPickerProps = {
  /** In the order they are shown. */
  items: SystemPickerItem[];
  /** The system whose page this is. */
  current: SystemKey;
  /** `chips` (default), a row that wraps; `rows`, a list with each system's note. */
  variant?: "chips" | "rows";
  /** The nav's accessible name. */
  label?: string;
  className?: string;
};

/** The transit systems as links, one of them the page's own. No state and no script: each system is a page. */
export function SystemPicker({ items, current, variant = "chips", label = "Transit system", className }: SystemPickerProps) {
  const rows = variant === "rows";
  return (
    <nav aria-label={label} className={cx(s.root, className)}>
      <ul className={rows ? s.rows : s.chips}>
        {items.map(({ system, name, href, note }) => {
          const here = system === current;
          return (
            <li key={system}>
              <a href={href} aria-current={here ? "page" : undefined} className={cx(rows ? s.row : s.chip, "ct-motion")}>
                <SystemTile system={system} size={rows ? 32 : 28} />
                {rows ? (
                  <>
                    <span className={s.words}>
                      <span className="ct-text-body-strong">{name}</span>
                      {note ? <><span className="ct-sr">, </span><span className={cx("ct-text-small", s.note)}>{note}</span></> : null}
                    </span>
                    {here ? (
                      <span className={cx("ct-text-small", s.showing)}><span className="ct-sr">, </span><Icon name="check" size={16} />Showing</span>
                    ) : (
                      <span className={s.chevron}><Icon name="chevron-right" size={20} /></span>
                    )}
                  </>
                ) : (
                  <>
                    <span className={cx("ct-text-body-strong", s.name)}>{name}</span>
                    {here ? <Icon name="check" size={16} /> : null}
                  </>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
