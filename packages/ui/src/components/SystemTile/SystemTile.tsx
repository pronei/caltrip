import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Icon, KIND_ICON } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./SystemTile.module.css";

export type SystemTileProps = {
  system: SystemKey;
  /** 32 (default) beside two lines of words or a heading; 28 in a large chip; 24 in a list's row or a Chip; 20 for a system named in passing. */
  size?: 20 | 24 | 28 | 32;
  className?: string;
};

/** The vehicle's size on each tile; at 20 the stylesheet draws it at 13. */
const GLYPH = { 20: 16, 24: 16, 28: 17, 32: 20 } as const;

/** A system's mark: its kind of vehicle on a tile in its colour. Decorative, so the system's name always sits beside it. */
export function SystemTile({ system, size = 32, className }: SystemTileProps) {
  return (
    <span className={cx(s.tile, s[system], className)} data-size={size} aria-hidden="true">
      <Icon name={KIND_ICON[system]} size={GLYPH[size]} />
    </span>
  );
}
