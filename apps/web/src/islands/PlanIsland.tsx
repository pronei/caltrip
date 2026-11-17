import { useEffect, useRef, useState } from "react";
import { Button, Cadence, CadenceKey, Checkbox, InfoTip, DelayTag, EmptyState, Icon, ServiceBadge, Skeleton, carry, tick, type Service } from "@caltrip/ui";
import { StationBar, noDirect } from "../components/StationBar";
import { planPair } from "../lib/places";
import type { Pair } from "../lib/trips";
import s from "./PlanIsland.module.css";
import { clockMinutes } from "../lib/clock";
import { useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";

/** One option; `dep` is minutes on the moment's clock (past 1440 after midnight), so the bars share one axis. */
export type PlanOption = { train: number; service: Service; departs: string; arrives: string; dep: number; delayMinutes?: number };
type Props = {
  /** Scenario: the default pair's options at its moment, with the illustrative live layer. Otherwise empty. */
  options: PlanOption[];
  /** Departures to the destination in the next hour, for the Cadence strip. */
  cadence: { time: string; service: Service }[];
  fixture: Pair;
  stations: { id: string; name: string }[];
  /** Scenario: its moment. Otherwise absent, and the island reads the clock after hydration. */
  now?: string;
  timeZone: string;
  fare: string;
  /** Trains with a /ride page. */
  rides: number[];
};
type Result = { options: PlanOption[]; cadence: Props["cadence"]; fare: string; source: "illustrative" | "schedule" } | "loading" | "offline";

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmt = (n: number, meridiem = true) => { const h = Math.floor(n / 60) % 24; return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")}${meridiem ? (h < 12 ? " AM" : " PM") : ""}`; };

/**
 * Trip options for any pair of stations as duration bars on one shared time axis, from the origin's schedule file.
 * With the scenario on, the page renders the default pair at its moment; otherwise the options are worked out after
 * hydration at the rider's clock (or `?at=`), and again each minute.
 */
export default function PlanIsland({ options: initial, cadence, fixture, stations, now: scenarioNow, timeZone, fare, rides }: Props) {
  const scenario = SCENARIO && scenarioNow ? scenarioNow : null;
  const [pair, setPair] = useState<Pair>(fixture);
  const [at, setAt] = useState<string | null>(scenario);
  const clock = useNow();
  const moment = at ?? (scenario ? null : clock?.toISOString() ?? null);
  const [result, setResult] = useState<Result>(scenario ? { options: initial, cadence, fare, source: "illustrative" } : "loading");
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  const show = (p: Pair, when: string, quiet = false) => {
    setPair(p);
    if (scenario && when === scenario && p.from === fixture.from && p.to === fixture.to) return setResult({ options: initial, cadence, fare, source: "illustrative" });
    if (!quiet) setResult("loading");
    // Loaded after hydration (and only then): the page's first script carries none of it.
    import("../lib/trips").then((m) => m.planFor(p, when, timeZone)).then((r) => setResult({ ...r, source: "schedule" }), () => setResult("offline"));
  };
  useEffect(() => {
    const q = new URLSearchParams(location.search), a = q.get("at");
    const ids = stations.map((x) => x.id);
    // A lone ?from= or ?to= (Stations' "Plan from here") keeps the other end from the saved trip, else the default (#100).
    let base = fixture;
    try { const v = JSON.parse(localStorage.getItem("caltrip.savedTrip") ?? "null"); if (v && ids.includes(v.from) && ids.includes(v.to) && v.from !== v.to) base = { from: v.from, to: v.to }; } catch { /* the default */ }
    const next = planPair(q, ids, base);
    if (next !== base) setPair(next); // no usable end: the page keeps the pair it rendered
    if (a && !Number.isNaN(new Date(a).getTime())) setAt(a);
    setHydrated(true);
  }, []);
  // Once the moment is known, and each minute after: the next trains from it.
  const minute = moment ? Math.floor(new Date(moment).getTime() / 60_000) : null;
  useEffect(() => {
    if (moment && hydrated) show(pair, moment, typeof result !== "string");
  }, [minute, hydrated]);
  const update = (next: Pair) => {
    if (moment) show(next, moment);
    else setPair(next);
    history.replaceState(null, "", `/plan?from=${next.from}&to=${next.to}`);
  };

  const start = moment ? clockMinutes(moment, timeZone) : 0;
  const r = typeof result === "string" ? null : result;
  const options = r?.options ?? [];
  const shown = fastest ? options.filter((o) => o.service !== "local") : options;
  // The filter hides rows in CSS (:has(input:checked)), so no commit moves them: the remaining rows glide by hand.
  // The box has already changed when this runs, so it is set back for a moment to read (quietly) where the rows were.
  const filter = (on: boolean) => {
    const box = list.current?.parentElement?.querySelector<HTMLInputElement>('input[name="fastest"]');
    const mark = (quiet?: boolean) => list.current?.querySelectorAll<HTMLElement>(":scope > li").forEach((li, i) => carry(li, `opt-${options[i]!.train}-${options[i]!.dep}`, quiet));
    if (box) { box.checked = !on; mark(true); box.checked = on; }
    setFastest(on);
    requestAnimationFrame(() => mark());
    tick("land");
  };
  const ride = (o: PlanOption) => o.dep - mins(o.departs) + mins(o.arrives);
  const axisStart = Math.floor(start / 30) * 30;
  const axisEnd = Math.ceil(Math.max(start + 30, ...options.map((o) => ride(o) + (o.delayMinutes ?? 0))) / 30) * 30;
  const span = axisEnd - axisStart;
  const pct = (n: number) => `${((n - axisStart) / span) * 100}%`;
  const ticks = Array.from({ length: span / 30 + 1 }, (_, i) => axisStart + i * 30);

  return (
    <div className={s.root}>
      <section className={`card ${s.cadence}`} aria-labelledby="cadence-title">
        <div className={s.cadenceHead}>
          <h2 id="cadence-title" className="ct-text-label">Trains to {name(pair.to)}, next hour</h2>
          <InfoTip label="What the ticks mean" align="end" className="ct-js-only">
            <p>The strip runs from now, at the left, to an hour from now. The words beside it say the same thing: how often trains go, or the next three times.</p>
            <CadenceKey announce />
          </InfoTip>
        </div>
        {moment ? <Cadence now={new Date(moment)} timeZone={timeZone} departures={r?.cadence ?? []} /> : <p className={`${s.count} ${s.cadenceHold} ct-js-only`} role="status">Loading…</p>}
      </section>
      <StationBar stations={stations} pair={pair} onChange={update} action="/plan" hydrated={hydrated}>
        <p className={`${s.when} ${scenario ? "" : "ct-js-only"}`}><Icon name="clock" size={16} /> Leaving {!at || at === scenario ? "now" : "at"}{moment ? <> · <span className={s.mono}>{fmt(start)}</span></> : null}</p>
      </StationBar>

      {result === "loading" ? (
        // About as tall as the five options that replace it, so what follows doesn't move when they arrive (#95).
        <div className={`${s.pending} ct-js-only`}>
          <p className={s.count} role="status">Loading trains from {name(pair.from)}…</p>
          <Skeleton variant="card" count={5} />
        </div>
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
            <Checkbox label="Fastest only" name="fastest" className={s.fastest} checked={fastest} onChange={filter} />
          </div>
          <p className={s.count} aria-live="polite">
            {fastest ? `Express and Limited only: ${shown.length} of ${options.length} trains` : `${options.length} trains, ${fmt(options[0].dep)} to ${fmt(options.at(-1)!.dep)}`}
          </p>
          <div className={s.axis} aria-hidden="true">
            {ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{fmt(t, false)}</span>)}
          </div>
          <ol ref={list} className={s.list}>
            {options.map((o, i) => {
              const d = o.dep, a = ride(o);
              return (
                <li key={`${o.train}-${o.dep}`} data-service={o.service} data-vt-scope className={s.option}>
                  <details name="plan-option" open={i === 0}>
                    <summary className={s.summary}>
                      <span className={s.top}>
                        <ServiceBadge service={o.service} />
                        <span className={s.mono} data-vt="chip"><span className="ct-sr">Train </span>{o.train}</span>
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
                    <div className={`${s.detail} ct-fade`}>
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
