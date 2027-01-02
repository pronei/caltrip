import { useId, useRef, type FormEvent, type ReactNode } from "react";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./Search.module.css";

export type SearchProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  /** Accessible label for the field. Default "Search stations, trains and help". */
  label?: string;
  placeholder?: string;
  /** URL the form GETs when there is no `onSubmit` (and before hydration), so search works without script. A string only. */
  action?: string;
  /** Query parameter name for the field when the form submits itself. Default "q". */
  name?: string;
  /** Inside the bar before Clear: a short status, such as the page's count. Keep it mounted, so its changes are announced. */
  status?: ReactNode;
  /** Inside the bar after Clear: one more control, such as "Near me". */
  after?: ReactNode;
  /** Results list slot, rendered under the field (e.g. a <ul> of links). */
  results?: ReactNode;
  className?: string;
};

/** The search field: a labelled search input in a role="search" form, with a leading icon, a clear button and a results slot. */
export function Search({ value, onChange, onSubmit, action, name = "q", label = "Search stations, trains and help", placeholder = "Station, train or help", status, after, results, className }: SearchProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const submit = (e: FormEvent) => {
    if (!onSubmit && action) return; // let the browser GET the action URL
    e.preventDefault();
    onSubmit?.(value);
  };
  return (
    <div className={cx(s.root, className)}>
      <form role="search" className={cx(s.form, (status || after) ? s.bar : undefined)} onSubmit={submit} action={action} method={action ? "get" : undefined}>
        <label htmlFor={id} className="ct-sr">{label}</label>
        <span className={s.icon}><Icon name="search" size={20} /></span>
        <input
          ref={input}
          id={id}
          type="search"
          name={name}
          className={s.input}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => onChange(e.currentTarget.value)}
        />
        {status}
        {value ? (
          <button type="button" className={s.clear} aria-label="Clear search" onClick={() => { onChange(""); input.current?.focus(); }}>
            <Icon name="close" size={20} />
          </button>
        ) : null}
        {after}
      </form>
      {results ? <div className={s.results}>{results}</div> : null}
    </div>
  );
}
