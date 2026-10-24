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
  /** Results list slot, rendered under the field (e.g. a <ul> of links). */
  results?: ReactNode;
  className?: string;
};

/** The search field: a labelled search input in a role="search" form, with a leading icon, a clear button and a results slot. */
export function Search({ value, onChange, onSubmit, label = "Search stations, trains and help", placeholder = "Station, train or help", results, className }: SearchProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit?.(value);
  };
  return (
    <div className={cx(s.root, className)}>
      <form role="search" className={s.form} onSubmit={submit}>
        <label htmlFor={id} className="ct-sr">{label}</label>
        <span className={s.icon}><Icon name="search" size={20} /></span>
        <input
          ref={input}
          id={id}
          type="search"
          className={s.input}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => onChange(e.currentTarget.value)}
        />
        {value ? (
          <button type="button" className={s.clear} aria-label="Clear search" onClick={() => { onChange(""); input.current?.focus(); }}>
            <Icon name="close" size={20} />
          </button>
        ) : null}
      </form>
      {results ? <div className={s.results}>{results}</div> : null}
    </div>
  );
}
