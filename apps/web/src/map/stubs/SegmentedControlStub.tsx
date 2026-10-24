// Stub of the kit's SegmentedControl (docs/kit.md › Navigation and controls), links mode, until the kit's Navigation
// group merges; then import { SegmentedControl } from "@caltrip/ui" instead.
import type { MouseEvent } from "react";
import { cx } from "../format";
import s from "./SegmentedControlStub.module.css";

export type SegmentedControlStubProps = {
  /** Accessible name of the control, e.g. "Map zoom". */
  label: string;
  items: { id: string; label: string; href: string }[];
  /** id of the current item; it gets aria-current="page". */
  active: string;
  /** Called on a plain left click, so the page can act in place (the map snaps) instead of navigating. */
  onNavigate?: (id: string, event: MouseEvent<HTMLAnchorElement>) => void;
  className?: string;
};

export function SegmentedControlStub({ label, items, active, onNavigate, className }: SegmentedControlStubProps) {
  return (
    <nav aria-label={label} className={cx(s.root, className)}>
      <ul className={s.track}>
        {items.map((item) => (
          <li key={item.id} className={s.cell}>
            <a
              href={item.href}
              className={s.item}
              aria-current={item.id === active ? "page" : undefined}
              onClick={(e) => {
                if (!onNavigate || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                onNavigate(item.id, e);
              }}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
