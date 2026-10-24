// Stub of the kit's Legend (docs/kit.md › Trains and time; thread/kit has the same props) until the kit merges;
// then import { Legend } from "@caltrip/ui".
import type { Service } from "../data/types";
import { cx } from "../format";
import s from "./LegendStub.module.css";

export type LegendStubProps = {
  items: { swatch: Service | "departed"; label: string }[];
  /** Expose the legend to assistive tech. Off by default: the chips it explains carry their own hidden text. */
  announce?: boolean;
  className?: string;
};

export function LegendStub({ items, announce = false, className }: LegendStubProps) {
  return (
    <ul className={cx(s.root, className)} aria-hidden={announce ? undefined : true}>
      {items.map((item) => (
        <li key={item.label} className={s.item}>
          <span className={cx(s.swatch, s[item.swatch])} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
