import type { ReactNode } from "react";
import { cx } from "../../lib/format";
import s from "./MarkKey.module.css";

export type MarkKeyItem = { mark: ReactNode; label: string; detail?: string };
export type MarkKeyProps = {
  /** Names the key, as a heading and as the region's label: "Trains", "Stations". */
  title: string;
  items: MarkKeyItem[];
  className?: string;
};

/** A key: each mark beside its meaning in words, as a labelled region holding a heading and a list. */
export function MarkKey({ title, items, className }: MarkKeyProps) {
  return (
    <section className={cx(s.root, className)} aria-label={title}>
      <h3 className={cx(s.title, "ct-text-label")}>{title}</h3>
      <ul className={s.list}>
        {items.map((it, i) => (
          <li key={`${i}-${it.label}`} className={s.item}>
            <span className={s.mark} aria-hidden="true">{it.mark}</span>
            <span className={s.text}>
              <span className={s.label}>{it.label}</span>
              {it.detail ? <span className={s.detail}>{it.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
