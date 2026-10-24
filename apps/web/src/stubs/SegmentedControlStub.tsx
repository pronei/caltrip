import { useRef, type KeyboardEvent } from "react";
import s from "./SegmentedControlStub.module.css";

// Stub for @caltrip/ui SegmentedControl (docs/kit.md › Navigation and controls): tablist of buttons, or links.
type Tabs = { items: { id: string; label: string; controls?: string }[]; value: string; onChange: (id: string) => void; label: string; className?: string };
type Links = { items: { label: string; href: string }[]; active: string; label: string; className?: string };
export type SegmentedControlStubProps = Tabs | Links;

export function SegmentedControlStub(props: SegmentedControlStubProps) {
  const ref = useRef<HTMLDivElement>(null);
  if ("active" in props) {
    return (
      <nav aria-label={props.label} className={[s.root, props.className].filter(Boolean).join(" ")}>
        {props.items.map((x) => (
          <a key={x.href} href={x.href} className={s.item} aria-current={x.href === props.active ? "page" : undefined}>{x.label}</a>
        ))}
      </nav>
    );
  }
  const { items, value, onChange } = props;
  const onKey = (e: KeyboardEvent) => {
    const i = items.findIndex((x) => x.id === value);
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const next = items[(n + items.length) % items.length];
    onChange(next.id);
    ref.current?.querySelector<HTMLButtonElement>(`[data-id="${next.id}"]`)?.focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label={props.label} className={[s.root, props.className].filter(Boolean).join(" ")} onKeyDown={onKey}>
      {items.map((x) => (
        <button key={x.id} type="button" role="tab" data-id={x.id} className={s.item} aria-selected={x.id === value} aria-controls={x.controls}
          tabIndex={x.id === value ? 0 : -1} onClick={() => onChange(x.id)}>
          {x.label}
        </button>
      ))}
    </div>
  );
}
