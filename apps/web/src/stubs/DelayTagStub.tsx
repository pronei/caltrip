import { IconStub } from "./IconStub";
import s from "./DelayTagStub.module.css";
// Stub for @caltrip/ui DelayTag (docs/kit.md › Trains and time). 0 minutes = on time.
export type DelayTagStubProps = { minutes?: number; onTime?: boolean; className?: string };

export function DelayTagStub({ minutes, onTime, className }: DelayTagStubProps) {
  if (onTime || minutes === 0) {
    return <span className={[s.root, s.onTime, className].filter(Boolean).join(" ")}><IconStub name="check" size={16} />On time</span>;
  }
  if (!minutes) return null;
  return <span className={[s.root, s.late, className].filter(Boolean).join(" ")}>+{minutes}<span aria-hidden="true"> min</span><span className="ct-sr"> minutes late</span></span>;
}
