import s from "./LegendStub.module.css";
// Stub for @caltrip/ui Legend (docs/kit.md › Trains and time). aria-hidden by default: what it explains carries its own hidden text.
export type LegendStubProps = { items: { swatch: "express" | "limited" | "local" | "departed"; label: string }[]; className?: string };

export function LegendStub({ items, className }: LegendStubProps) {
  return (
    <ul className={[s.root, className].filter(Boolean).join(" ")} aria-hidden="true">
      {items.map((x) => <li key={x.swatch}><span className={`${s.swatch} ${s[x.swatch]}`} />{x.label}</li>)}
    </ul>
  );
}
