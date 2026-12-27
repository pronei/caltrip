import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Cadence, CadenceKey, Checkbox, DelayTag, EmptyState, Icon, InfoTip, LiveDot, Provenance, ServiceBadge, Skeleton, carry, tick } from "@caltrip/ui";
import type { StationView, TripView } from "@caltrip/data/live/browser";
import { StationBar, type BarStation } from "../components/StationBar";
import { planPair } from "../lib/places";
import type { Pair, PlanCadence, PlanDay, PlanOption } from "../lib/trips";
import s from "./PlanIsland.module.css";
import { clockMinutes } from "../lib/clock";
import { alertsFor, cadenceNote, departureFor, goneWhy, overlay, type Row } from "../lib/plan";
import { whereNow } from "../lib/where";
import type { Contender } from "../lib/compare";
import type PlanDetail from "./PlanDetail";
import { ageSeconds, useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";

export type { PlanOption };
// What a row opens to. With the scenario on it is in the page, so it reads without script; otherwise it is a chunk
// loaded once the options are there. `SCENARIO` is a build-time constant: a real build drops this branch, and the page's
// first script doesn't carry what only an open row needs.
const scenarioDetail: typeof PlanDetail | null = SCENARIO ? (await import("./PlanDetail")).default : null;
type Props = {
  /** Scenario: the default pair's options at its moment, with the illustrative live layer. Otherwise empty. */
  options: PlanOption[];
  /** Departures to the destination in the next hour, for the Cadence strip. */
  cadence: PlanCadence[];
  fixture: Pair;
  stations: BarStation[];
  /** Scenario: its moment. Otherwise absent, and the island reads the clock after hydration. */
  now?: string;
  timeZone: string;
  fare: string;
  /** Trains with a /ride page. */
  rides: number[];
};
/** `at` is the moment (epoch ms) the options were worked out for: rows go when it passes them, once a minute, as before. */
type Result = PlanDay & { options: PlanOption[]; cadence: PlanCadence[]; fare: string; source: "illustrative" | "schedule"; at: number } | "loading" | "offline";

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
// Minutes past midnight to a clock time. A late train from before midnight can be negative after it, so wrap into one day.
const fmt = (m: number, meridiem = true) => { const n = ((m % 1440) + 1440) % 1440; const h = Math.floor(n / 60); return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")}${meridiem ? (h < 12 ? " AM" : " PM") : ""}`; };

/**
 * Trip options for any pair of stations as duration bars on one shared time axis, from the origin's schedule file.
 * With the scenario on, the page renders the default pair at its moment; otherwise the options are worked out after
 * hydration at the service's clock (`useNow`; or `?at=`), and again each minute.
 */
export default function PlanIsland({ options: initial, cadence, fixture, stations, now: scenarioNow, timeZone, fare, rides }: Props) {
  const scenario = SCENARIO && scenarioNow ? scenarioNow : null;
  const [pair, setPair] = useState<Pair>(fixture);
  const [at, setAt] = useState<string | null>(scenario);
  // 511's view of the origin: one stream covers every row (the scenario's moment isn't now, so it never subscribes).
  const live = useLive<StationView>(SCENARIO ? null : pair.from);
  const clock = useNow(live);
  const moment = at ?? (scenario ? null : clock?.toISOString() ?? null);
  const [result, setResult] = useState<Result>(scenario ? { options: initial, cadence, fare, source: "illustrative", at: Date.parse(scenario) } : "loading");
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  // The pair is known after hydration (it may come from the address): until then nothing on the page names a station
  // of it outside the station bar, since the HTML is the default pair's whatever the address asks for (#148).
  const known = Boolean(scenario) || hydrated;
  // The row that is open (a <details name> keeps one): its train's own trip is followed while it is.
  const [openTrain, setOpenTrain] = useState<number | null>(null);
  // That train's own trip view: the stream the open row follows (one per topic per page, so this is the same one).
  const trip = useLive<TripView>(SCENARIO ? null : openTrain);
  // Another pair's list opens with every row closed: no row is open, so no train's trip is followed. Without this the
  // same train in the next list (swap and swap back) followed its trip with its row closed (#149).
  useEffect(() => setOpenTrain(null), [pair.from, pair.to]);
  const [Lazy, setLazy] = useState<typeof PlanDetail | "failed" | null>(null);
  const Detail = scenarioDetail ?? (typeof Lazy === "function" ? Lazy : null);
  const list = useRef<HTMLOListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const axis = useRef<HTMLDivElement>(null);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  // Each request for options gets a number; only the latest one's answer is shown. A slower file for a pair the rider
  // has already left (swap, then swap back while it loads) would otherwise land last, under the wrong heading (#142).
  const asked = useRef(0);
  const show = (p: Pair, when: string, quiet = false) => {
    setPair(p);
    const n = ++asked.current;
    if (scenario && when === scenario && p.from === fixture.from && p.to === fixture.to) return setResult({ options: initial, cadence, fare, source: "illustrative", at: Date.parse(scenario) });
    if (!quiet) setResult("loading");
    const latest = (r: Result) => { if (n === asked.current) setResult(r); };
    // Loaded after hydration (and only then): the page's first script carries none of it.
    import("../lib/trips").then((m) => m.planFor(p, when, timeZone, stations)).then((r) => latest({ ...r, source: "schedule", at: new Date(when).getTime() }), () => latest("offline"));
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
  // The rows: the next five with 511's delay and status laid over them (nothing re-sorted).
  const rows = r ? overlay(r.options, live?.view ?? null, r.at) : [];
  const options = rows.map((x) => x.o);
  const nowMs = moment ? new Date(moment).getTime() : 0;
  // On a day with no Express or Limited at all the filter is off, and the page says why; the rider's choice is kept.
  const fast = fastest && !r?.allLocal;
  const shown = fast ? options.filter((o) => o.service !== "local") : options;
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

  // A row leaves the list when its train goes (511 says so, or its time passes on the minute). If focus was in it, it
  // would fall to the page: it moves to the next row still listed (or the list's heading), and one status line says why
  // (#150). `focused` is the row focus is in, kept from focus events, since a removed element sends none.
  const rowKey = (o: PlanOption) => `${o.train}-${o.dep}`;
  const focused = useRef<string | null>(null);
  const before = useRef<Row[]>([]);
  const [gone, setGone] = useState("");
  useEffect(() => {
    const on = (e: FocusEvent) => {
      const li = e.target instanceof Element ? e.target.closest("li[data-row]") : null;
      focused.current = li && list.current?.contains(li) ? li.getAttribute("data-row") : null;
    };
    document.addEventListener("focusin", on);
    return () => document.removeEventListener("focusin", on);
  }, []);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = rows;
    // The open row's train has gone with its row: no row is open, so its trip isn't followed any longer.
    if (r && openTrain !== null && !rows.some((x) => x.o.train === openTrain)) setOpenTrain(null);
    const k = focused.current, i = was.findIndex((x) => rowKey(x.o) === k);
    if (!k || i < 0 || rows.some((x) => rowKey(x.o) === k)) return;
    focused.current = null;
    if (document.activeElement && document.activeElement !== document.body) return; // focus is somewhere already
    const next = was.slice(i + 1).find((x) => rows.some((y) => rowKey(y.o) === rowKey(x.o)));
    const to = next ? list.current?.querySelector<HTMLElement>(`li[data-row="${rowKey(next.o)}"] > details > summary`) : heading.current;
    to?.focus();
    setGone(goneWhy(was[i]!.o, live?.view, name(pair.from)));
  });
  // How each row compares with the others, counting a delay where there is one (the origin's: 511's station view
  // carries no arrival time, so the delay is taken to the arrival as the bar does).
  const contenders: Contender[] = rows.map(({ o, status, delay = 0 }) => ({
    train: o.train, delay: Math.max(0, delay), out: status === "cancelled" || status === "departed",
    leavesAt: o.departsAt + Math.max(0, delay) * 60_000,
    arrivesAt: o.departsAt + (mins(o.arrives) - mins(o.departs) + Math.max(0, delay)) * 60_000,
  }));
  // The Cadence strip: a cancelled train is no longer one of the trains in the hour.
  const inTheHour = (r?.cadence ?? []).filter((c) => departureFor(c, live?.view)?.status !== "cancelled");
  // The fare is the same on every train, so it is said once, with where to tap.
  const rate = (amount: string) => (
    <p className={s.rate}>
      {amount === "–" ? "Clipper" : <><span className={s.mono}>{amount}</span> with Clipper</>} · tap on at {name(pair.from)}, tap off at {name(pair.to)}
    </p>
  );
  const alertsOf = (o: PlanOption) => alertsFor(o, pair, live?.view);
  const stationLive = rows.some((x) => x.live) || rows.some((x) => alertsOf(x.o).length);
  // What the open row says of where its train is, as the row works it out (a stale view says nothing): 511's too, so
  // the foot counts it, and doesn't say live data isn't there under it, or that every time is the timetable's (#145).
  const opened = rows.find((x) => x.o.train === openTrain)?.o;
  const where = opened && trip && !trip.stale ? whereNow(trip.view, opened, pair, name, timeZone) : null;
  const anyLive = stationLive || where !== null;
  // The feed the foot's dot and time are for: the station's when it has something, else the open row's trip.
  const feed = stationLive ? live : where ? trip : null;
  const age = ageSeconds(feed, clock);
  const from511 = feed?.cached ? "this device's last copy from 511, not current" : feed?.source === "replay" ? "a replayed 511 recording, on its clock" : "from 511";
  const detail = !anyLive ? (options.length ? "Live delays and alerts aren't available for these trains right now." : undefined)
    : !where ? `Times are the published timetable; delays and alerts are ${from511}.`
    : stationLive ? `Times are the published timetable, except where the ${opened!.train} is now; that, delays and alerts are ${from511}.`
    : `Times are the published timetable, except where the ${opened!.train} is now, which is ${from511}.`;
  // The open row's code comes once there are rows to open, a moment after the options. If it can't load (offline, or a
  // deploy replaced the file), a row opens to its published stops alone; another pair's rows try again.
  const hasRows = rows.length > 0;
  useEffect(() => { if (!SCENARIO && hasRows) import("./PlanDetail").then((m) => setLazy(() => m.default), () => setLazy("failed")); }, [hasRows]);
  const axisStart = Math.floor(start / 30) * 30;
  // The axis reaches the latest expected arrival: 511's delay (or the scenario's) counted, so a late stub is never cut (#147).
  const late = (x: (typeof rows)[number]) => (x.status === "cancelled" ? 0 : Math.max(0, x.delay ?? 0));
  const axisEnd = Math.ceil(Math.max(start + 30, ...rows.map((x) => ride(x.o) + late(x))) / 30) * 30;
  const span = axisEnd - axisStart;
  const pct = (n: number) => `${((n - axisStart) / span) * 100}%`;
  const ticks = Array.from({ length: span / 30 + 1 }, (_, i) => axisStart + i * 30);
  // A tick label that would touch the one before it is hidden (its place on the axis stays), so a long span on a
  // narrow screen never prints "12:301:00" (#110). Labels are absolutely placed: hiding one moves nothing.
  useEffect(() => {
    const el = axis.current;
    if (!el) return;
    const fit = () => {
      let right = -Infinity;
      for (const label of Array.from(el.children) as HTMLElement[]) {
        label.style.visibility = "";
        const r = label.getBoundingClientRect();
        if (r.left < right + 6) label.style.visibility = "hidden";
        else right = r.right;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [axisStart, axisEnd, result]);

  // Nothing left to list, and why: from the timetable (`lib/no-direct.ts`), or only its title when the last listed train has
  // just gone and the next minute's answer isn't here yet.
  const why = r?.why;
  const legs = why?.legs.map((l) => <Button key={l.from} variant="secondary" href={`${why.legsToday ? "/plan" : "/timetable"}?from=${l.from}&to=${l.to}`}>{name(l.from)} → {name(l.to)}</Button>);

  return (
    <div className={s.root}>
      {/* Why a row that held focus has gone (#150). There from the start, so the words are announced when they come. */}
      <p className="ct-sr" role="status">{gone}</p>
      {/* The next hour needs the rider's clock: without script (and no scenario moment) the card would be an empty box. */}
      <section className={`card ${s.cadence} ${scenario ? "" : "ct-js-only"}`} aria-labelledby="cadence-title">
        <div className={s.cadenceHead}>
          <h2 id="cadence-title" className="ct-text-label">{known ? `Trains to ${name(pair.to)}, next hour` : "Trains in the next hour"}</h2>
          <InfoTip label="What the ticks mean" align="end" className="ct-js-only">
            <p>The strip runs from now, at the left, to an hour from now. The words beside it say how many trains go in that hour and how far apart they are; the rows below have the times.</p>
            <CadenceKey announce />
          </InfoTip>
        </div>
        {moment ? <Cadence now={new Date(moment)} timeZone={timeZone} departures={inTheHour} label={cadenceNote(inTheHour, nowMs)} /> : <p className={`${s.count} ${s.cadenceHold} ct-js-only`} role="status">Loading…</p>}
      </section>
      <StationBar stations={stations} pair={pair} onChange={update} action="/plan" hydrated={hydrated}>
        <p className={`${s.when} ${scenario ? "" : "ct-js-only"}`}><Icon name="clock" size={16} /> Leaving {!at || at === scenario ? "now" : "at"}{moment ? <> · <span className={s.mono}>{fmt(start)}</span></> : null}</p>
      </StationBar>

      {result === "loading" ? (
        // About as tall as the five options that replace it, so what follows doesn't move when they arrive (#95).
        <div className={`${s.pending} ct-js-only`}>
          {/* A line as long as the fare line, in the page already, so the largest text is painted with the page and not after
              the options (#95). It names no fare and no station: the page's HTML is the same for every pair, and the
              pair is known only after hydration, so the default pair's fare would be the wrong one on any other (#148). */}
          <p className={s.rate}>One Clipper fare for every train · tap on where you board, tap off where you get off</p>
          {/* No station either: the line would change at hydration, and a status line's new words count as a shift. */}
          <p className={s.count} role="status">Loading trains…</p>
          <Skeleton variant="card" count={5} />
        </div>
      ) : result === "offline" || !options.length ? (
        <EmptyState
          title={result === "offline" ? `Can't load trains from ${name(pair.from)}` : why?.title ?? `No trains from ${name(pair.from)} to ${name(pair.to)} right now`}
          body={result === "offline" ? "You seem to be offline. Try again when you're back online." : why?.body}
          action={legs?.length ? <div className={s.legs}>{legs}</div> : why?.kind === "none" ? undefined : <Button variant="secondary" href={`/timetable?from=${pair.from}&to=${pair.to}`}>Open the timetable</Button>}
        />
      ) : (
        <section className={s.results} aria-labelledby="plan-options">
          <div className={s.bar}>
            <h2 id="plan-options" ref={heading} tabIndex={-1} className="ct-text-heading">Trains to {name(pair.to)}</h2>
            <Checkbox label="Fastest only" name="fastest" className={s.fastest} checked={fast} disabled={Boolean(r!.allLocal)} aria-describedby={r!.allLocal ? "plan-all-local" : undefined} onChange={filter} />
          </div>
          {r!.note ? <p className={s.note}>{r!.note}</p> : null}
          {rate(r!.fare)}
          <p className={s.count} aria-live="polite">
            {fast ? `Express and Limited only: ${shown.length} of ${options.length} trains` : `${options.length} trains, ${fmt(options[0].dep)} to ${fmt(options.at(-1)!.dep)}`}
            {r!.allLocal ? <span id="plan-all-local"> · {r!.allLocal}</span> : null}
          </p>
          {fast && !shown.length ? (
            <div className={`card ${s.noneFast}`}>
              <p>None of these trains is an Express or a Limited.</p>
              <Button variant="secondary" size="sm" onClick={() => { heading.current?.focus(); filter(false); }}>Show all trains</Button>
            </div>
          ) : null}
          <div ref={axis} className={s.axis} aria-hidden="true" hidden={!shown.length}>
            {ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{fmt(t, false)}</span>)}
          </div>
          <ol ref={list} className={s.list}>
            {rows.map(({ o, status, delay }, i) => {
              const d = o.dep, a = ride(o), alerts = alertsOf(o);
              const from = Math.max(d, axisStart);
              return (
                <li key={rowKey(o)} data-row={rowKey(o)} data-service={o.service} data-status={status} data-vt-scope className={s.option}>
                  <details name="plan-option" onToggle={(e) => { const on = e.currentTarget.open; setOpenTrain((t) => (on ? o.train : t === o.train ? null : t)); }}>
                    <summary className={s.summary}>
                      <span className={s.head}>
                        <ServiceBadge service={o.service} />
                        <span className={s.mono} data-vt="chip"><span className="ct-sr">Train </span>{o.train}</span>
                      </span>
                      <span className={s.times}>
                        <span className="ct-sr">Departs </span><span className={s.mono}>{fmt(d)}</span> <span aria-hidden="true">→</span><span className="ct-sr">, arrives</span> <span className={s.mono}>{fmt(a)}</span>
                      </span>
                      <span className={s.duration}><span className="ct-sr">, </span>{a - d} min</span>
                      {/* What 511 says of the train. The slot is there before it says anything, so nothing moves when it does. */}
                      <span className={s.status}>
                        {status === "cancelled" ? <span className={s.word}><span className="ct-sr">, </span>Cancelled</span>
                          : status === "departed" ? <span className={s.word}><span className="ct-sr">, </span>Departed</span>
                          : <DelayTag minutes={delay} />}
                      </span>
                      <Icon name="chevron-down" size={16} className={`${s.chev} ${s.end}`} />
                      <span className={s.track} aria-hidden="true">
                        <span className={`${s.dur} ${s[o.service]}`} style={{ left: pct(from), width: `${((a - from) / span) * 100}%` }} />
                        {delay && delay > 0 && status !== "cancelled" ? <span className={s.delay} style={{ left: pct(a), width: `${(Math.max(0, Math.min(delay, axisEnd - a)) / span) * 100}%` }} /> : null}
                      </span>
                    </summary>
                    {Detail ? <Detail o={o} i={i} contenders={contenders} pair={pair} name={name} alerts={alerts} timeZone={timeZone} ride={rides.includes(o.train) && status !== "cancelled"} open={openTrain === o.train} /> : (
                      <div className={s.detail}>
                        {Lazy === "failed" ? <>
                          {/* What the foot says comes from 511 is here too: where the open row's train is, and its alerts. */}
                          {opened === o && where ? <p className={s.where}>{where}</p> : null}
                          {alerts.map((al) => <p key={al.id} className={s.compare}>Alert: {al.title}</p>)}
                          <p className={s.runs}>Stops: {o.stops.map((x, k) => <span key={x.id}>{k ? " · " : ""}{name(x.id)} <span className={s.mono}>{fmt(mins(x.time))}</span></span>)}</p>
                          <p className={s.runs}>The rest of this train's details didn't load. Reload the page to try again.</p>
                        </> : null}
                      </div>
                    )}
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {/* Where the times come from, once for the whole list: the published timetable, with 511's delays and alerts when it has them. */}
      {SCENARIO || result === "offline" ? null : (
        <div className={s.foot}>
          {feed && age !== null ? <LiveDot ageSeconds={age} stale={feed.stale} /> : null}
          <Provenance
            source={feed ? (feed.source === "replay" ? "illustrative" : "live") : "schedule"}
            asOf={feed?.asOf ? new Date(feed.asOf) : undefined}
            now={clock ?? undefined}
            detail={detail}
          />
        </div>
      )}
      {/* In the HTML too, for the page's pair (the page's own script points it at the address's before hydration); gone when nothing is listed. */}
      {result === "loading" || options.length ? <p className={s.later}><a data-later href={`/timetable?from=${pair.from}&to=${pair.to}`}>Later trains in the timetable</a></p> : null}
    </div>
  );
}
