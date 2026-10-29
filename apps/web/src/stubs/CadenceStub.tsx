import type { Service } from "@caltrip/ui";
import s from "./CadenceStub.module.css";
import { clockMinutes } from "../lib/clock";

// Stub for @caltrip/ui Cadence (docs/kit.md › Trains and time). `now` is ISO (Date in the kit spec), read in `timeZone`.
export type CadenceStubProps = { now: string; timeZone: string; departures: { time: string; service: Service }[]; windowMinutes?: number; className?: string };

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const short = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")}`; };

export function CadenceStub({ now, timeZone, departures, windowMinutes = 60, className }: CadenceStubProps) {
  const start = clockMinutes(now, timeZone);
  const inWindow = departures.filter((d) => mins(d.time) >= start && mins(d.time) <= start + windowMinutes);
  const gaps = inWindow.slice(1).map((d, i) => mins(d.time) - mins(inWindow[i].time));
  const regular = gaps.length >= 2 && gaps.every((g) => g === gaps[0]);
  const label = !inWindow.length ? "No trains in the next hour"
    : regular ? `Every ${gaps[0]} min` : `Next ${inWindow.slice(0, 3).map((d) => short(d.time)).join(", ")}`;
  return (
    <div className={[s.root, className].filter(Boolean).join(" ")}>
      <div className={s.strip} aria-hidden="true">
        <span className={s.now}>now</span>
        {inWindow.map((d) => (
          <span key={d.time + d.service} className={`${s.tick} ${s[d.service]}`} style={{ left: `${((mins(d.time) - start) / windowMinutes) * 100}%` }} />
        ))}
        <span className={s.end}>+{windowMinutes} min</span>
      </div>
      <p className={s.label}>{label}</p>
    </div>
  );
}
