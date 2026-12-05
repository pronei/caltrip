import { useEffect, useMemo, useRef, useState } from "react";
import type { ScheduleCalendar } from "@caltrip/data";
import type { TripView } from "@caltrip/data/live/browser";
import { AlertCard, Button, DelayTag, Icon, LiveDot, Provenance, ServiceBadge, TimeDisplay, Toggle, TrackPill, tick, type Service } from "@caltrip/ui";
import { alertsFrom, alertTopic, isCurrent, whereLabel } from "../lib/alerts";
import { ageSeconds, useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import s from "./RideIsland.module.css";

/** Every station between the rider's origin and stop; `time` only where this train is scheduled to stop and the schedule says when. */
export type RideStation = { id: string; name: string; time?: string };
/** One timetable the train number runs to: its calendar, and its time at each of `stations` (null where it doesn't stop). */
export type RideRun = { calendar: ScheduleCalendar; times: (string | null)[] };
type Props = {
  train: string;
  service: Service;
  from: string;
  to: string;
  stations: RideStation[];
  /** Scenario: minutes since midnight, Pacific, at its moment. Otherwise absent; the island reads the clock. */
  nowMinutes?: number;
  /** Without the scenario: every timetable the train runs to, so the island can pick today's run (or the next). */
  runs?: RideRun[];
  track?: string;
  delayMinutes?: number;
};
export type Run = { date: string; times: (string | null)[]; first: number; dayStart: number };

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" });
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const hhmm = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(Math.floor(n) % 60).padStart(2, "0")}`;
const clock12 = (n: number) => { const h = Math.floor(n / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(n) % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const STOP_H = 52, PASS_H = 26;
/** The first sentence: Ride shows alerts compact, and the Alerts page has the rest. */
const firstSentence = (t: string) => /^[^.!?]*[.!?]/.exec(t)?.[0] ?? t;
/** A station's name from its id where the ride doesn't pass it ("san-mateo" → "San Mateo"). */
const titled = (id: string) => id.replace(/(^|-)(\w)/g, (_, d: string, c: string) => `${d ? " " : ""}${c.toUpperCase()}`);

/** On board: the trip as a vertical route mark with the train gliding between schedule positions. */
export default function RideIsland(p: Props) {
  // Without the scenario: the run that matters now, its times, and 511's view of it.
  const live = useLive<TripView>(SCENARIO ? null : Number(p.train));
  const now = useNow(live);
  const minute = now ? Math.floor(now.getTime() / 60_000) : null;
  // The calendar code is a lazy chunk (lib/runs.ts), loaded after hydration.
  const [runs, setRuns] = useState<typeof import("../lib/runs") | null>(null);
  useEffect(() => { if (p.runs) import("../lib/runs").then(setRuns); }, []);
  const run = useMemo(() => (p.runs && now && runs ? runs.pickRun(p.runs, now.getTime()) : null), [minute, runs]);
  const stations = run ? p.stations.map((x, i) => ({ ...x, time: run.times[i] ?? undefined })) : p.stations;
  const timed = stations.map((x, i) => ({ i, name: x.name, t: x.time ? mins(x.time) : NaN })).filter((x) => !Number.isNaN(x.t));
  const first = timed[0], last = timed.at(-1)!;
  const [replayClock, setClock] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);
  // 511 on this run: its delay at the rider's stop (or the latest it gave), and where it places the train.
  const trip = live?.view && run && live.view.serviceDate === run.date && live.view.runsToday ? live.view : null;
  const liveStops = trip?.stops.filter((x) => x.provenance !== "schedule" && x.delayMinutes !== undefined) ?? [];
  const liveDelay = trip ? (trip.stops.find((x) => x.stationId === p.stations.at(-1)!.id && x.delayMinutes !== undefined)?.delayMinutes ?? liveStops.at(-1)?.delayMinutes) : undefined;
  const delay = SCENARIO ? p.delayMinutes : liveDelay;
  // A tap when 511 changes the delay it gave (not when it first gives one). The trip view carries no track.
  const lastDelay = useRef(liveDelay);
  useEffect(() => {
    if (liveDelay === undefined) return;
    if (lastDelay.current !== undefined && lastDelay.current !== liveDelay) tick("change");
    lastDelay.current = liveDelay;
  }, [liveDelay]);
  const runClock = run && now ? (now.getTime() - run.dayStart) / 60_000 : null;
  const clock = replayClock ?? (SCENARIO ? (p.nowMinutes ?? 0) : runClock);
  const [remind, setRemind] = useState(false);
  const [notice, setNotice] = useState<"remind" | "arrived" | null>(null);
  const reminded = useRef(false);
  // The replay is a prototype control, not a rider feature: dev server, or ?replay on a built page (#27).
  const [devReplay, setDevReplay] = useState(import.meta.env.DEV);
  useEffect(() => { if (new URLSearchParams(location.search).has("replay")) setDevReplay(true); }, []);

  // Fractional station index along the trip: where 511 places the train, else interpolated on scheduled times
  // (shifted by 511's delay when it gave one; no dwell).
  // The scenario shows its delay without moving the train (as it always has); 511's delay moves it.
  const shift = SCENARIO || replayClock !== null ? 0 : (delay ?? 0);
  const at = clock === null ? null : clock - shift;
  let pos = 0;
  const placed = replayClock === null && trip?.position ? [trip.position.between[0], trip.position.between[1]].map((id) => stations.findIndex((x) => x.id === id)) : null;
  if (placed && placed[0]! >= 0 && placed[1]! >= 0) pos = placed[0]! + trip!.position!.fraction * (placed[1]! - placed[0]!);
  else if (at !== null && at >= last.t) pos = last.i;
  else if (at !== null && at > first.t) {
    const k = timed.findIndex((x, j) => at >= x.t && at < timed[j + 1].t);
    pos = timed[k].i + ((at - timed[k].t) / (timed[k + 1].t - timed[k].t)) * (timed[k + 1].i - timed[k].i);
  }
  const phase = at === null || at < first.t ? (placed && pos > first.i ? "riding" : "before") : at >= last.t ? "arrived" : "riding";
  const next = timed.find((x) => x.i > pos) ?? last;
  const stopsAway = timed.filter((x) => x.i > pos).length;

  const offsets: number[] = [];
  const total = p.stations.reduce((y, x) => { const h = x.time ? STOP_H : PASS_H; offsets.push(y + h / 2); return y + h; }, 0);
  const lo = Math.floor(pos), hi = Math.min(Math.ceil(pos), offsets.length - 1);
  const markerY = offsets[lo] + (offsets[hi] - offsets[lo]) * (pos - lo);

  useEffect(() => {
    if (!replaying) return;
    const id = setInterval(() => setClock((c) => (c === null || c >= last.t + 1 ? c : c + 1)), 1000);
    return () => clearInterval(id);
  }, [replaying]);
  useEffect(() => {
    if (phase === "arrived" && replaying) { setNotice("arrived"); setReplaying(false); }
    const near = stopsAway === 2;
    if (remind && phase === "riding" && near && !reminded.current) { reminded.current = true; setNotice("remind"); }
  }, [clock, remind]);

  const startReplay = () => { reminded.current = false; setNotice(null); setClock(first.t - 2); setReplaying(true); };
  const yourTime = last.t + (delay ?? 0);
  const label = (n: number) => {
    if (n <= 0) return "now";
    if (n < 120) return `in ${Math.round(n)} min`;
    // Not today, or hours away: say when.
    const today = now ? TODAY.format(now) : null;
    return run && today && run.date !== today && n > 12 * 60 ? `on ${DAY.format(new Date(`${run.date}T12:00:00Z`))}` : `in ${Math.floor(n / 60)} h ${Math.round(n % 60)} min`;
  };
  const age = ageSeconds(live, now);
  // 511's current alerts for this train, its route, its stations or the whole line (the trip stream's own targeting).
  const alerts = !SCENARIO && live?.view ? live.view.alerts.filter(isCurrent) : [];
  const stationName = (id: string) => p.stations.find((x) => x.id === id)?.name ?? titled(id);
  // The alerts' own age, not the trip's: their copy can be hours older than the trip updates (#158).
  const from = live ? alertsFrom(live, now) : "From 511";

  return (
    <div className={s.root}>
      <section className={`card ${s.panel}`} aria-labelledby="ride-title">
        <p className={s.train}>
          <ServiceBadge service={p.service} />
          <span className={s.mono} data-vt="chip" style={{ viewTransitionName: "chip" }}>Train {p.train}</span>
          <DelayTag minutes={delay} />
          {/* In the line it already has: arriving moves nothing. The cards are under the stops. */}
          {alerts.length ? <a className={`${s.alertLink} ct-arrive`} href="#ride-alerts"><Icon name="alert" size={16} />{alerts.length} {alerts.length === 1 ? "alert" : "alerts"}</a> : null}
        </p>
        <h1 id="ride-title" className="ct-text-title">{p.from} <span aria-hidden="true">→</span><span className="ct-sr"> to </span> {p.to}</h1>


        <div className={s.next} aria-live="polite">
          {clock === null ? (
            <>
              {/* As tall as the lines that replace it (label, stop, time), so the stops below don't move (#95). */}
              <p className="ct-text-label ct-js-only" aria-hidden="true">{"\u00a0"}</p>
              <span className={`${s.hold} ct-js-only`} aria-hidden="true" />
              <p className={`${s.eta} ct-js-only`} role="status">{p.runs && now && runs && !run ? `Train ${p.train} doesn't run in the coming week.` : `Finding train ${p.train}…`}</p>
            </>
          ) : phase === "before" ? (
            <>
              <p className="ct-text-label">Boards at</p>
              <p className={s.big}>{first.name}</p>
              <p className={s.eta}><TimeDisplay time={hhmm(first.t)} /> <span>leaves {label(first.t + shift - clock)}</span> <TrackPill track={p.track} /></p>
            </>
          ) : phase === "riding" ? (
            <>
              <p className="ct-text-label">{next.i === last.i ? "Next stop is yours" : "Next stop"}</p>
              <p className={s.big}>{next.name}</p>
              <p className={s.eta}><TimeDisplay time={hhmm(next.t)} /> <span>{label(next.t + shift - clock)}</span></p>
            </>
          ) : (
            <>
              <p className="ct-text-label">Arrived</p>
              <p className={s.big}>{last.name}</p>
            </>
          )}
        </div>

        <p className={s.arrive}>
          <span>Arrive {p.to}</span>
          <TimeDisplay time={hhmm(yourTime)} />
          {delay && delay > 0 ? <span className={s.note}>with the {delay} min delay</span> : delay && delay < 0 ? <span className={s.note}>{-delay} min early</span> : null}
        </p>

        <Toggle
          checked={remind}
          onChange={setRemind}
          label="Remind me two stops out"
          description={`Before ${last.name}, while there is time to get ready.`}
        />

        {notice === "remind" ? (
          <p className={`${s.notice} ${s.heads} ct-arrive`} role="status"><Icon name="bell" size={20} /> Two stops to {last.name}: {next.name}, then yours.</p>
        ) : notice === "arrived" || phase === "arrived" ? (
          <p className={`${s.notice} ${s.tap} ct-arrive`} role="status"><Icon name="check" size={20} /> You're at {last.name}. Tap off with Clipper on the platform as you leave.</p>
        ) : null}

        {devReplay ? <div className={s.replay}>
          {replaying
            ? <Button variant="secondary" size="sm" onClick={() => setReplaying(false)}>Pause replay</Button>
            : <Button variant="secondary" size="sm" onClick={startReplay}>{phase === "before" ? "Replay this ride" : "Replay from the start"}</Button>}
          <span className={s.note}>{replaying ? `Schedule replay at 60×, ${clock12(clock ?? 0)}` : "Dev only: plays the published schedule at 60× speed"}</span>
        </div> : null}
      </section>

      <section className={`card ${s.route}`} aria-labelledby="ride-stops">
        <h2 id="ride-stops" className="ct-text-heading">Stops</h2>
        <div className={s.line}>
          <span className={s.rail} aria-hidden="true" style={{ top: offsets[0], bottom: total - offsets.at(-1)! }} />
          <span className={s.done} aria-hidden="true" style={{ top: offsets[0], height: markerY - offsets[0] }} />
          {clock !== null ? <span className={`${s.marker} ${s[p.service]}`} aria-hidden="true" style={{ transform: `translateY(${markerY}px)` }} /> : null}
          <ol className={s.list}>
            {stations.map((x, i) => {
              const yours = i === stations.length - 1;
              const passed = i < pos || (phase === "arrived" && !yours);
              if (!x.time) return (
                <li key={x.id} className={`${s.pass} ${passed ? s.passed : ""}`} style={{ height: PASS_H }}>
                  <span className={s.tick} aria-hidden="true" />
                  <span>{x.name}<span className="ct-sr">, not a stop for this train</span></span>
                </li>
              );
              return (
                <li key={x.id} className={`${s.stop} ${passed ? s.passed : ""} ${yours ? s.yours : ""}`} style={{ height: STOP_H }}>
                  <span className={s.dot} aria-hidden="true" />
                  <span className={s.name}>{x.name}{yours ? <span className={s.tag}>your stop</span> : null}</span>
                  <TimeDisplay time={x.time} muted={passed} />
                </li>
              );
            })}
          </ol>
        </div>
      </section>
      {alerts.length ? (
        <section id="ride-alerts" className={s.alerts} aria-labelledby="ride-alerts-title">
          <h2 id="ride-alerts-title" className="ct-text-heading">Alerts for train {p.train}</h2>
          <ul className={s.alertList}>
            {alerts.map((a) => (
              <li key={a.id} className="ct-arrive">
                <AlertCard severity={a.severity} label={alertTopic(a)} title={a.title} body={firstSentence(a.body)} href="/alerts"
                  when={`${whereLabel(a, stationName)} · ${from}`} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!SCENARIO && clock !== null ? (
        <div className={s.source}>
          {trip && age !== null && (placed || liveDelay !== undefined) ? <LiveDot ageSeconds={age} stale={live!.stale} /> : null}
          <Provenance
            source={trip && (placed || liveDelay !== undefined) ? (live!.source === "replay" ? "illustrative" : "live") : "schedule"}
            asOf={trip && live!.asOf ? new Date(live!.asOf) : undefined}
            now={now ?? undefined}
            detail={trip && placed && trip.position?.estimated ? `Delay from ${live!.source === "replay" ? "a replayed 511 recording" : "511"}${live!.cached ? ", this device's last copy, not current" : ""}; the position is estimated from ${live!.source === "replay" ? "the recording's" : "511's"} expected stop times, which its reported position contradicted; the times shown are the published timetable.`
              : trip && placed ? `Position and delay from ${live!.source === "replay" ? "a replayed 511 recording" : "511"}${live!.cached ? ", this device's last copy, not current" : ""}; stop times from the published timetable.`
              : trip && liveDelay !== undefined ? `Delay from ${live!.source === "replay" ? "a replayed 511 recording" : "511"}; the position is estimated from the timetable.`
              : "Positions are estimated from scheduled times; no live data for this train right now."}
          />
        </div>
      ) : null}
    </div>
  );
}
