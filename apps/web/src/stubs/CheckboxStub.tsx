import type { InputHTMLAttributes, ReactNode } from "react";
import s from "./CheckboxStub.module.css";
// Stub for @caltrip/ui Checkbox (docs/kit.md › Navigation and controls): native checkbox inside a label pill.
export type CheckboxStubProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode };

export function CheckboxStub({ label, className, ...input }: CheckboxStubProps) {
  return (
    <label className={[s.root, className].filter(Boolean).join(" ")}>
      <input type="checkbox" className={s.input} {...input} />
      <span>{label}</span>
    </label>
  );
}
