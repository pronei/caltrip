import type { Service } from "../ServiceBadge/ServiceBadge";
import { cx } from "../../lib/format";
import s from "./Legend.module.css";

export type LegendItem = { swatch: Service | "departed"; label: string };
export type LegendProps = {
  items?: LegendItem[];
  /** Expose the legend to assistive tech. Off by default: the chips it explains carry their own hidden text. */
  announce?: boolean;
  className?: string;
};

/** The default key: the three services and departed. */
export const LEGEND_SERVICES: LegendItem[] = [
  { swatch: "express", label: "Express" },
  { swatch: "limited", label: "Limited" },
  { swatch: "local", label: "Local" },
  { swatch: "departed", label: "Departed" },
];

/** A row of 16×12 swatches with labels that explains the service colours beside a table or map. */
export function Legend({ items = LEGEND_SERVICES, announce = false, className }: LegendProps) {
  return (
    <ul className={cx(s.root, className)} aria-hidden={announce ? undefined : true}>
      {items.map((it) => (
        <li key={it.swatch + it.label} className={s.item}>
          <span className={cx(s.swatch, s[it.swatch])} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
