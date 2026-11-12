import { LiveDotStub } from "./LiveDotStub";
import { clockMinutes } from "../lib/clock";
// Stub for @caltrip/ui DayPart (docs/kit.md › Trains and time). `now` is an ISO string (not in the kit spec: Date there), read in `timeZone`.
export type DayPartStubProps = { now: string; timeZone: string; ageSeconds: number; label?: string };

export function dayPart(now: string, timeZone: string): string {
  const h = Math.floor(clockMinutes(now, timeZone) / 60);
  return h >= 4 && h < 11 ? "morning" : h < 16 && h >= 11 ? "midday" : h >= 16 && h < 21 ? "evening" : "late night";
}

export function DayPartStub({ now, timeZone, ageSeconds, label }: DayPartStubProps) {
  return (
    <p style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: 0 }}>
      <span className="ct-text-label" style={{ color: "var(--ct-ink-3)" }}>{label ?? `Your ${dayPart(now, timeZone)} trip`}</span>
      <LiveDotStub ageSeconds={ageSeconds} />
    </p>
  );
}
