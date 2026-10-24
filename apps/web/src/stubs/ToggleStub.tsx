import { useId, type ReactNode } from "react";
import s from "./ToggleStub.module.css";
// Stub for @caltrip/ui Toggle (docs/kit.md › Navigation and controls): role="switch" on a real button, always labelled.
export type ToggleStubProps = { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; description?: ReactNode; className?: string };

export function ToggleStub({ checked, onChange, label, description, className }: ToggleStubProps) {
  const id = useId();
  return (
    <div className={[s.root, className].filter(Boolean).join(" ")}>
      <span className={s.text}>
        <span id={`${id}-l`} className={s.label}>{label}</span>
        {description ? <span id={`${id}-d`} className={s.description}>{description}</span> : null}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-l`} aria-describedby={description ? `${id}-d` : undefined}
        className={s.track} onClick={() => onChange(!checked)}>
        <span className={s.knob} aria-hidden="true" />
      </button>
    </div>
  );
}
