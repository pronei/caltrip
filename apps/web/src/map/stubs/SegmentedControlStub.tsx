// Stub of the kit's SegmentedControl in links mode (docs/kit.md › Navigation and controls; thread/kit has the same
// props) until the kit merges; then import { SegmentedControl } from "@caltrip/ui". Plain links: the page decides
// whether a click navigates or acts in place.
import { cx } from "../format";
import s from "./SegmentedControlStub.module.css";

export type SegmentedControlStubProps = {
  /** Names the group for assistive tech, e.g. "Map tier". */
  label: string;
  items: { label: string; href: string }[];
  /** Index of the current page's item; it gets aria-current="page". */
  active: number;
  className?: string;
};

export function SegmentedControlStub({ label, items, active, className }: SegmentedControlStubProps) {
  return (
    <nav aria-label={label} className={cx(s.root, className)}>
      <ul className={s.track}>
        {items.map((item, i) => (
          <li key={item.href} className={s.cell}>
            <a href={item.href} className={s.item} aria-current={i === active ? "page" : undefined}>
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
