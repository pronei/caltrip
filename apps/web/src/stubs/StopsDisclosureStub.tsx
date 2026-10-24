import { useId, useState } from "react";
import { IconStub } from "./IconStub";
import s from "./StopsDisclosureStub.module.css";

// Stub for @caltrip/ui StopsDisclosure (docs/kit.md › Trains and time).
export type StopsDisclosureStubProps = { durationMinutes: number; stops: { name: string; time: string; isYours?: boolean }[]; defaultOpen?: boolean };

export function StopsDisclosureStub({ durationMinutes, stops, defaultOpen = false }: StopsDisclosureStubProps) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const before = stops.filter((x) => !x.isYours).length;
  return (
    <div className={s.root}>
      <button type="button" className={s.button} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className={s.label}>{durationMinutes} min ·</span>
        <span className={s.label}>{before} {before === 1 ? "stop" : "stops"} <IconStub name="chevron-down" size={16} className={[s.chev, open ? s.open : ""].join(" ")} /></span>
      </button>
      <ol id={id} className={s.list} hidden={!open}>
        {stops.map((x) => (
          <li key={x.name} className={x.isYours ? s.yours : undefined}>
            <span className={s.dot} aria-hidden="true" />
            <span className={s.name}>{x.name}{x.isYours ? <span className={s.tag}>your stop</span> : null}</span>
            <span className={s.time}>{fmt(x.time)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
function fmt(t: string) { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")}`; }
