// Stub of the kit's Legend (docs/kit.md › Trains and time) until that group merges; then import { Legend } from "@caltrip/ui".
import type { Service } from "../data/types";
import { cx } from "../format";
import s from "./LegendStub.module.css";

export type LegendStubProps = {
  items: { swatch: Service | "departed"; label: string }[];
  /** Hidden from assistive tech by default: the things it explains carry their own hidden text. */
  hidden?: boolean;
  className?: string;
};

export function LegendStub({ items, hidden = true, className }: LegendStubProps) {
  return (
    <ul className={cx(s.root, className)} aria-hidden={hidden || undefined}>
      {items.map((item) => (
        <li key={item.label} className={s.item}>
          <span className={cx(s.swatch, s[item.swatch])} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
