// Stub of the kit's ScaleBar (docs/kit.md › Map; thread/kit has the same props) until the kit merges; then import
// { ScaleBar } from "@caltrip/ui".
import { cx } from "../format";
import s from "./ScaleBarStub.module.css";

export type ScaleBarStubProps = {
  /** Ground distance the bar stands for: 10000 → "10 km", 500 → "500 m". */
  meters: number;
  /** The bar's length on screen at the map's zoom and latitude. */
  pixels: number;
  className?: string;
};

export function formatDistance(meters: number): string {
  return meters >= 1000 ? `${Number((meters / 1000).toFixed(1))} km` : `${Math.round(meters)} m`;
}

/** An end-capped line with its distance. Decorative: the tiers' text says where things are. */
export function ScaleBarStub({ meters, pixels, className }: ScaleBarStubProps) {
  return (
    <div className={cx(s.root, className)} aria-hidden="true">
      <span className={s.bar} style={{ width: Math.max(16, Math.round(pixels)) }} />
      <span className={s.label}>{formatDistance(meters)}</span>
    </div>
  );
}
