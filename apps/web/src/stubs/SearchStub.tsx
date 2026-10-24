import { useId, type ReactNode } from "react";
import { IconStub } from "./IconStub";
import s from "./SearchStub.module.css";

// Stub for @caltrip/ui Search (docs/kit.md › Navigation and controls).
export type SearchStubProps = {
  value?: string;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  results?: ReactNode;
  /** Not in the kit spec: HTML-first form target and field name, so search works without script. */
  action?: string;
  name?: string;
  label?: string;
  autoFocus?: boolean;
};

export function SearchStub({ value, onChange, onSubmit, results, action, name = "q", label = "Search", autoFocus }: SearchStubProps) {
  const id = useId();
  const controlled = value !== undefined;
  return (
    <form role="search" className={s.root} action={action} method="get"
      onSubmit={onSubmit ? (e) => { e.preventDefault(); onSubmit(value ?? ""); } : undefined}>
      <label htmlFor={id} className="ct-sr">{label}</label>
      <span className={s.field}>
        <IconStub name="search" size={20} className={s.icon} />
        <input id={id} name={name} type="search" className={s.input} placeholder="Station, train or help" autoComplete="off" autoFocus={autoFocus}
          {...(controlled ? { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange?.(e.target.value) } : {})} />
        {controlled && value ? (
          <button type="button" className={s.clear} aria-label="Clear search" onClick={() => onChange?.("")}>×</button>
        ) : null}
      </span>
      {results}
    </form>
  );
}
