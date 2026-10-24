import s from "./LiveDotStub.module.css";
// Stub for @caltrip/ui LiveDot (docs/kit.md › Foundations).
export type LiveDotStubProps = { ageSeconds: number; stale?: boolean; className?: string };

export function LiveDotStub({ ageSeconds, stale = ageSeconds > 90, className }: LiveDotStubProps) {
  const text = stale ? `Stale · ${Math.max(1, Math.round(ageSeconds / 60))} min` : `Live · ${ageSeconds} s ago`;
  return (
    <span className={[s.root, stale ? s.stale : "", className].filter(Boolean).join(" ")}>
      <span className={s.dot} aria-hidden="true" />
      {text}
    </span>
  );
}
