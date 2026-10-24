// Stub of the kit's ScaleBar (docs/kit.md › Map) until the kit's Map group merges; then import { ScaleBar } from "@caltrip/ui".
import { cx } from "../format";
import s from "./ScaleBarStub.module.css";

export type ScaleBarStubProps = {
  /** "10 km", "500 m". */
  label: string;
  /** How many CSS pixels that distance spans at the map's zoom and latitude. */
  width: number;
  className?: string;
};

/** An end-capped line with its distance. Decorative: the tiers' text says where things are. */
export function ScaleBarStub({ label, width, className }: ScaleBarStubProps) {
  return (
    <div className={cx(s.root, className)} aria-hidden="true">
      <span className={s.bar} style={{ width }} />
      <span className={s.label}>{label}</span>
    </div>
  );
}
