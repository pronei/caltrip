import { useEffect, useState } from "react";
import { Button, Cadence, Checkbox, DelayTag, EmptyState, Icon, ServiceBadge, type Service } from "@caltrip/ui";
import { StationBar, noDirect } from "../components/StationBar";
import type { Pair } from "../lib/trips";
import s from "./PlanIsland.module.css";
import { clockMinutes } from "../lib/clock";

/** One option; `dep` is minutes on the moment's clock (past 1440 after midnight), so the bars share one axis. */
export type PlanOption = { train: number; service: Service; departs: string; arrives: string; dep: number; delayMinutes?: number };
type Props = {
  /** The default pair's options at the scenario's moment, with the illustrative live layer. */
  options: PlanOption[];
  /** Departures to the destination in the next hour, for the Cadence strip. */
  cadence: { time: string; service: Service }[];
  fixture: Pair;
  stations: { id: string; name: string }[];
  now: string;
  timeZone: string;
  fare: string;
  /** Trains with a /ride page. */
  rides: number[];
};
type Result = { options: PlanOption[]; cadence: Props["cadence"]; fare: string; source: "illustrative" | "schedule" } | "loading" | "offline";

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmt = (n: number, meridiem = true) => { const h = Math.floor(n / 60) % 24; return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")}${meridiem ? (h < 12 ? " AM" : " PM") : ""}`; };

/** Trip options for any pair of stations as duration bars on one shared time axis. Other pairs come from the origin's schedule file. */
export default function PlanIsland({ options: initial, cadence, fixture, stations, now, timeZone, fare, rides }: Props) {
  const [pair, setPair] = useState<Pair>(fixture);
  const [moment, setMoment] = useState(now);
  const [result, setResult] = useState<Result>({ options: initial, cadence, fare, source: "illustrative" });
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  const show = (p: Pair, at: string) => {
    setPair(p);
    if (at === now && p.from === fixture.from && p.to === fixture.to) return setResult({ options: initial, cadence, fare, source: "illustrative" });
    setResult("loading");
    // Loaded only for another pair or moment: the default page needs none of it.
    import("../lib/trips").then((m) => m.planFor(p, at, timeZone)).then((r) => setResult({ ...r, source: "schedule" }), () => setResult("offline"));
  };
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const from = q.get("from"), to = q.get("to"), at = q.get("at");
    const valid = (id: string | null) => !!id && stations.some((x) => x.id === id);
    const m = at && !Number.isNaN(new Date(at).getTime()) ? at : now;
    setMoment(m);
    if ((valid(from) && valid(to) && from !== to) || m !== now) show(valid(from) && valid(to) && from !== to ? { from: from!, to: to! } : fixture, m);
    setHydrated(true);
  }, []);
  const update = (next: Pair) => {
    show(next, moment);
    history.replaceState(null, "", `/plan?from=${next.from}&to=${next.to}`);
  };

  const start = clockMinutes(moment, timeZone);
  const r = typeof result === "string" ? null : result;
  const options = r?.options ?? [];
  const shown = fastest ? options.filter((o) => o.service !== "local") : options;
  const ride = (o: PlanOption) => o.dep - mins(o.departs) + mins(o.arrives);
  const axisStart = Math.floor(start / 30) * 30;
  const axisEnd = Math.ceil(Math.max(start + 30, ...options.map((o) => ride(o) + (o.delayMinutes ?? 0))) / 30) * 30;
  const span = axisEnd - axisStart;
  const pct = (n: number) => `${((n - axisStart) / span) * 100}%`;
  const ticks = Array.from({ length: span / 30 + 1 }, (_, i) => axisStart + i * 30);

  return (
    <div className={s.root}>
      <section className={`card ${s.cadence}`} aria-labelledby="cadence-title">
        <h2 id="cadence-title" className="ct-text-label">Trains to {name(pair.to)}, next hour</h2>
        <Cadence now={new Date(moment)} timeZone={timeZone} departures={r?.cadence ?? []} />
      </section>
      <StationBar stations={stations} pair={pair} onChange={update} action="/plan" hydrated={hydrated}>
        <p className={s.when}><Icon name="clock" size={16} /> Leaving {moment === now ? "now" : "at"} · <span className={s.mono}>{fmt(start)}</span></p>
      </StationBar>

      {result === "loading" ? (
        <p className={s.count} role="status">Loading trains from {name(pair.from)}…</p>
      ) : result === "offline" || !options.length ? (
        <EmptyState
          title={result === "offline" ? `Can't load trains from ${name(pair.from)}` : `No trains from ${name(pair.from)} to ${name(pair.to)}`}
          body={result === "offline" ? "You seem to be offline. Try again when you're back online." : noDirect(pair)}
          action={<Button variant="secondary" href={`/timetable?from=${pair.from}&to=${pair.to}`}>Open the timetable</Button>}
        />
      ) : (
        <section className={s.results} aria-labelledby="plan-options">
          <div className={s.bar}>
            <h2 id="plan-options" className="ct-text-heading">Trains to {name(pair.to)}</h2>
            <Checkbox label="Fastest only" name="fastest" className={s.fastest} checked={fastest} onChange={setFastest} />
          </div>
          <p className={s.count} aria-live="polite">
            {fastest ? `Express and Limited only: ${shown.length} of ${options.length} trains` : `${options.length} trains, ${fmt(options[0].dep)} to ${fmt(options.at(-1)!.dep)}`}
          </p>
          <div className={s.axis} aria-hidden="true">
            {ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{fmt(t, false)}</span>)}
          </div>
          <ol className={s.list}>
            {options.map((o, i) => {
              const d = o.dep, a = ride(o);
              return (
                <li key={`${o.train}-${o.dep}`} data-service={o.service} className={s.option}>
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
                        <DelayTag minutes={o.delayMinutes} />
                        <span className={s.fare}><span className="ct-sr">, fare </span>{r!.fare}</span>
                        <Icon name="chevron-down" size={16} className={s.chev} />
                      </span>
                      <span className={s.track} aria-hidden="true">
                        <span className={`${s.dur} ${s[o.service]}`} style={{ left: pct(d), width: `${((a - d) / span) * 100}%` }} />
                        {o.delayMinutes ? <span className={s.delay} style={{ left: pct(a), width: `${(o.delayMinutes / span) * 100}%` }} /> : null}
                      </span>
                    </summary>
                    <div className={s.detail}>
                      <p className={s.tap}><Icon name="check" size={16} /> Tap on with Clipper at {name(pair.from)} before you board, and tap off at {name(pair.to)}.</p>
                      {rides.includes(o.train) ? <Button variant="secondary" size="sm" href={`/ride/${o.train}`}>Ride the {o.train}</Button> : null}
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
