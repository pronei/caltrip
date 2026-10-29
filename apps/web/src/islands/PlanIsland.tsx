import { useEffect, useState } from "react";
import { Button, ServiceBadge, type Service } from "@caltrip/ui";
import { CheckboxStub } from "../stubs/CheckboxStub";
import { DelayTagStub } from "../stubs/DelayTagStub";
import { EmptyStateStub } from "../stubs/EmptyStateStub";
import { IconStub } from "../stubs/IconStub";
import s from "./PlanIsland.module.css";
import { clockMinutes } from "../lib/clock";

export type PlanOption = { train: string; service: Service; departs: string; arrives: string; delayMinutes?: number };
type Pair = { from: string; to: string };
type Props = { options: PlanOption[]; fixture: Pair; stations: { id: string; name: string }[]; now: string; timeZone: string; fare: string };

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmt = (n: number, meridiem = true) => { const h = Math.floor(n / 60) % 24; return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")}${meridiem ? (h < 12 ? " AM" : " PM") : ""}`; };

/** Trip options for a pair of stations as duration bars on one shared time axis. */
export default function PlanIsland({ options, fixture, stations, now, timeZone, fare }: Props) {
  const [pair, setPair] = useState<Pair>(fixture);
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const from = q.get("from"), to = q.get("to");
    if (from && to && stations.some((x) => x.id === from) && stations.some((x) => x.id === to)) setPair({ from, to });
    setHydrated(true);
  }, []);
  const update = (next: Pair) => {
    setPair(next);
    history.replaceState(null, "", `/plan?from=${next.from}&to=${next.to}`);
  };

  const hasData = pair.from === fixture.from && pair.to === fixture.to;
  const shown = fastest ? options.filter((o) => o.service !== "local") : options;
  const start = clockMinutes(now, timeZone);
  const axisStart = Math.floor(start / 30) * 30;
  const axisEnd = Math.ceil(Math.max(...options.map((o) => mins(o.arrives) + (o.delayMinutes ?? 0))) / 30) * 30;
  const span = axisEnd - axisStart;
  const pct = (n: number) => `${((n - axisStart) / span) * 100}%`;
  const ticks = Array.from({ length: span / 30 + 1 }, (_, i) => axisStart + i * 30);

  return (
    <div className={s.root}>
      <form className={`card ${s.od}`} action="/plan" method="get" onSubmit={(e) => e.preventDefault()}>
        <label className={s.field}><span className="ct-text-label">From</span>
          <select name="from" className={s.select} value={pair.from} onChange={(e) => update({ ...pair, from: e.target.value })}>
            {stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <button type="button" className={s.swap} aria-label="Swap origin and destination" onClick={() => update({ from: pair.to, to: pair.from })}>
          <IconStub name="arrow-swap" size={20} />
        </button>
        <label className={s.field}><span className="ct-text-label">To</span>
          <select name="to" className={s.select} value={pair.to} onChange={(e) => update({ ...pair, to: e.target.value })}>
            {stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <p className={s.when}><IconStub name="clock" size={16} /> Leaving now · <span className={s.mono}>{fmt(start)}</span></p>
        {!hydrated ? <Button type="submit" variant="secondary" size="sm" className={s.submit}>Show trains</Button> : null}
      </form>

      {!hasData ? (
        <EmptyStateStub
          title={`No trains in the prototype for ${name(pair.from)} → ${name(pair.to)}`}
          body={<>The prototype carries the weekday evening San Francisco → Palo Alto schedule. <a href={`/plan?from=${fixture.from}&to=${fixture.to}`} onClick={(e) => { e.preventDefault(); update(fixture); }}>Show that trip</a>.</>}
        />
      ) : (
        <section className={s.results} aria-labelledby="plan-options">
          <div className={s.bar}>
            <h2 id="plan-options" className="ct-text-heading">Trains to {name(pair.to)}</h2>
            <CheckboxStub label="Fastest only" name="fastest" className={s.fastest} checked={fastest} onChange={(e) => setFastest(e.target.checked)} />
          </div>
          <p className={s.count} aria-live="polite">
            {fastest ? `Express and Limited only: ${shown.length} of ${options.length} trains` : `${options.length} trains, ${fmt(mins(options[0].departs))} to ${fmt(mins(options.at(-1)!.departs))}`}
          </p>
          <div className={s.axis} aria-hidden="true">
            {ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{fmt(t, false)}</span>)}
          </div>
          <ol className={s.list}>
            {options.map((o, i) => {
              const d = mins(o.departs), a = mins(o.arrives);
              return (
                <li key={o.train} data-service={o.service} className={s.option}>
                  <details name="plan-option" open={i === 0}>
                    <summary className={s.summary}>
                      <span className={s.top}>
                        <ServiceBadge service={o.service} />
                        <span className={s.mono}><span className="ct-sr">Train </span>{o.train}</span>
                        <span className={s.duration}>{a - d} min</span>
                      </span>
                      <span className={s.mid}>
                        <span className={s.times}>
                          <span className={s.mono}>{fmt(d)}</span> <span aria-hidden="true">→</span><span className="ct-sr">, arrives</span> <span className={s.mono}>{fmt(a)}</span>
                        </span>
                        <DelayTagStub minutes={o.delayMinutes} />
                        <span className={s.fare}><span className="ct-sr">, fare </span>{fare}</span>
                        <IconStub name="chevron-down" size={16} className={s.chev} />
                      </span>
                      <span className={s.track} aria-hidden="true">
                        <span className={`${s.dur} ${s[o.service]}`} style={{ left: pct(d), width: `${((a - d) / span) * 100}%` }} />
                        {o.delayMinutes ? <span className={s.delay} style={{ left: pct(a), width: `${(o.delayMinutes / span) * 100}%` }} /> : null}
                      </span>
                    </summary>
                    <div className={s.detail}>
                      <p className={s.tap}><IconStub name="check" size={16} /> Tap on with Clipper at {name(pair.from)} before you board, and tap off at {name(pair.to)}.</p>
                      <Button variant="secondary" size="sm" href={`/ride/${o.train}`}>Ride the {o.train}</Button>
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
