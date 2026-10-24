import { LiveDotStub } from "./LiveDotStub";
// Stub for @caltrip/ui DayPart (docs/kit.md › Trains and time). `now` is an ISO string with offset (not in the kit spec: Date there).
export type DayPartStubProps = { now: string; ageSeconds: number; label?: string };

export function dayPart(now: string): string {
  const h = Number(now.slice(11, 13));
  return h >= 4 && h < 11 ? "morning" : h < 16 && h >= 11 ? "midday" : h >= 16 && h < 21 ? "evening" : "late night";
}

export function DayPartStub({ now, ageSeconds, label }: DayPartStubProps) {
  return (
    <p style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: 0 }}>
      <span className="ct-text-label" style={{ color: "var(--ct-ink-3)" }}>{label ?? `Your ${dayPart(now)} trip`}</span>
      <LiveDotStub ageSeconds={ageSeconds} />
    </p>
  );
}
