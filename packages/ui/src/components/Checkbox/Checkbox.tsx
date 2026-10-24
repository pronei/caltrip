import type { InputHTMLAttributes } from "react";
import { cx } from "../../lib/format";
import s from "./Checkbox.module.css";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "className"> & {
  /** Visible label inside the pill. */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
};

/** A native checkbox inside a label pill, the "Fastest only" pattern for filters. */
export function Checkbox({ label, checked, onChange, className, disabled, ...rest }: CheckboxProps) {
  return (
    <label className={cx(s.root, checked && s.on, disabled && s.disabled, className)}>
      <input {...rest} type="checkbox" className={s.input} checked={checked} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span>{label}</span>
    </label>
  );
}
