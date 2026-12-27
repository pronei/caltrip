import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, EmptyState, SavedTrip, StatusStrip, Toast } from "@caltrip/ui";
import type { AlertsView, StationView } from "@caltrip/data/live/browser";
import type { Pair, WhyNone } from "../lib/no-direct";
import type { Hero, Tip } from "../lib/hero";
import { nowOffsetMs, useLive, useNow } from "../lib/live";
import { LIVE_URL, SCENARIO } from "../lib/mode";
import type { BarStation } from "../components/StationBar";
import { PageSources } from "./PageSources";
import { useReminder } from "./useReminder";
import s from "./SavedTripIsland.module.css";

const KEY = "caltrip.savedTrip";
/** Storage can be blocked (cookies off, some private modes), and then every call throws: the choice holds for this visit only. */
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not kept */ } };
type Props = {
  /** Scenario only: the hero the page rendered for the default pair at the fixture moment, `now` as an ISO string. */
  trip?: Hero["trip"] & { now: string };
  saved: Pair;
  /** The line in order, as the pickers need it (lib/schedule.ts `PICKER_STATIONS`). */
  stations: BarStation[];
  /** Trains with a /ride page. */
  rides: number[];
  /** Scenario only: static HTML from the page (the route status and any tip), shown under the page's own hero. */
  below?: ReactNode;
};
type HeroModule = typeof import("../lib/hero");
type Fields = typeof import("./StationFields").StationFields;
type Loaded = { pair: Pair; src: Awaited<ReturnType<typeof import("../lib/trips").loadOrigin>>; m: HeroModule };
type View = { kind: "page" } | { kind: "loading" } | { kind: "ready"; loaded: Loaded } | { kind: "empty"; reason: "none" | "no-trains" | "offline" };

const fmt12 = (t: string) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`; };

/**
 * The Now hero: the rider's one saved trip, kept in localStorage. With the scenario on, the server HTML shows the
 * default pair at the fixture moment. Otherwise the HTML holds no moment (the page's <noscript> lists the day's
 * trains) and after hydration the hero is worked out from the origin's schedule file at the service's clock (`useNow`), with the
 * live service's delays where it has them. `?at=<ISO>` sets the moment (schedule only) for late-night checks.
 */
export default function SavedTripIsland({ trip, saved, stations, rides, below }: Props) {
  const [pair, setPair] = useState<Pair | null>(saved);
  const [view, setView] = useState<View>(SCENARIO && trip ? { kind: "page" } : { kind: "loading" });
  const [moment, setMoment] = useState<Date | null>(null);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;
  const asked = useRef(0);

  // Live values for the saved origin's board, unless a moment was set (it isn't now) or the scenario is on.
  const live = useLive<StationView>(view.kind === "ready" && !moment ? view.loaded.pair.from : null);
  // The status strip's alerts: the line-wide topic, as the Alerts page and the header count read them. The origin's
  // stream carries only alerts touching the origin, its trains and their routes, never one about the destination (#113).
  const lineAlerts = useLive<AlertsView>(view.kind === "ready" && !moment ? "alerts" : null);
  const clock = useNow(live);
  const at = moment ?? clock;

  const show = (p: Pair | null, when: Date | null) => {
    setPair(p);
    if (!p) return setView({ kind: "empty", reason: "none" });
    if (SCENARIO && trip && !when && p.from === saved.from && p.to === saved.to) return setView({ kind: "page" });
    setView({ kind: "loading" });
    const n = ++asked.current;
    // Loaded after hydration: the page's first script carries none of it.
    Promise.all([import("../lib/hero"), import("../lib/trips")])
      .then(([m, t]) => t.loadOrigin(p.from).then((src) => ({ m, src })))
      .then(({ m, src }) => { if (n === asked.current) setView({ kind: "ready", loaded: { pair: p, src, m } }); }, () => n === asked.current && setView({ kind: "empty", reason: "offline" }));
  };

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const none = q.get("trip") === "none";
    let kept: string | null = null;
    try {
      if (none) localStorage.removeItem(KEY);
      else kept = localStorage.getItem(KEY);
    } catch { /* storage blocked: nothing saved */ }
    if (!none && !kept) keep(KEY, (kept = JSON.stringify(saved))); // the default rider, also where nothing can be kept
    let p: Pair | null = null;
    try { p = JSON.parse(kept ?? "null"); } catch { /* treat as no trip */ }
    const a = q.get("at") ? new Date(q.get("at")!) : null;
    const valid = a && !Number.isNaN(a.getTime()) ? a : SCENARIO && trip && p && (p.from !== saved.from || p.to !== saved.to) ? new Date(trip.now) : null;
    setMoment(valid);
    show(p && stations.some((x) => x.id === p.from) && stations.some((x) => x.id === p.to) ? p : null, a && valid ? valid : null);
  }, []);

  // The hero at this minute, with live values laid over it.
  const minute = at ? Math.floor(at.getTime() / 60_000) : null;
  const hero: Hero | null | undefined = useMemo(() => {
    if (view.kind !== "ready" || !at) return undefined;
    const { m, src, pair: p } = view.loaded;
    const h = m.heroAt(src.src, src.fares, p, at, name, rides);
    return h && !moment && live?.view ? m.withLive(h, live.view, at) : h;
  }, [view, minute, live?.view]);

  // Remind me is about the hero's own departure. The scenario's trip says only "18:20", on the day and offset of its moment.
  const onCard = view.kind === "page" && trip ? { trip, from: saved.from, scheduledAt: `${trip.now.slice(0, 11)}${trip.departs}:00${trip.now.slice(-6)}` }
    : view.kind === "ready" && hero ? { trip: hero.trip, from: view.loaded.pair.from, scheduledAt: hero.scheduledAt } : null;
  const { remind, toast, dismissToast } = useReminder(onCard && {
    operator: "caltrain", trip: String(onCard.trip.train), stop: onCard.from, scheduledAt: onCard.scheduledAt,
    tripName: `Train ${onCard.trip.train}`, stopName: onCard.trip.from,
  }, {
    offsetMs: nowOffsetMs(live), cancelled: view.kind === "ready" && Boolean(hero?.cancelled),
    // The heartbeat has measured the clock, or there won't be one: the service can't be reached.
    clockKnown: live != null && (live.clockOffsetMs !== null || (live.status !== "connecting" && live.status !== "live")),
  });

  // The saved-trip form's fields are a chunk of their own, fetched only when the form is drawn: most visits never draw
  // it, so Now's first script doesn't carry the pickers (#250). The loading card stays until they are here, so the
  // form doesn't arrive after the card around it; if they can't load (offline), the card goes without the form.
  const empty = view.kind === "empty" || (view.kind === "ready" && hero === null);
  const [fields, setFields] = useState<Fields | "failed" | null>(null);
  useEffect(() => {
    if (empty && fields === null) import("./StationFields").then((m) => setFields(() => m.StationFields), () => setFields("failed"));
  }, [empty]);
  const Fields = typeof fields === "function" ? fields : null;
  // Why the timetable has no train for the pair, worked out once per pair; the loading card stays until it is known too.
  const none = view.kind === "ready" && hero === null ? view.loaded.pair : null;
  const [why, setWhy] = useState<{ pair: Pair; is: WhyNone | null } | null>(null);
  useEffect(() => {
    if (none && at) import("../lib/trips").then((m) => m.whyNot(none, at.toISOString(), stations)).then((is) => setWhy({ pair: none, is }), () => setWhy({ pair: none, is: null }));
  }, [none, minute]);

  if (view.kind === "loading" || (view.kind === "ready" && hero === undefined) || (empty && fields === null) || (none && why?.pair !== none)) {
    return <p className={`card ${s.loading} ct-js-only`} role="status">{pair ? `Finding the next train from ${name(pair.from)} to ${name(pair.to)}…` : "Finding your trip…"}</p>;
  }
  if (view.kind === "ready" && hero === null) {
    return <Empty reason="no-trains" why={why?.is} pair={view.loaded.pair} saved={saved} stations={stations} name={name} Fields={Fields} onSave={(p) => { keep(KEY, JSON.stringify(p)); show(p, moment); }} />;
  }
  if (view.kind === "page" || view.kind === "ready") {
    const t = view.kind === "page" ? trip! : hero!.trip;
    const now = view.kind === "page" ? new Date(trip!.now) : at!;
    const showLive = view.kind === "ready" && live?.view && t.source === "live" && live.asOf !== null;
    const tip = view.kind === "ready" ? view.loaded.m.tipFor(hero!.trip, hero!.cancelled, hero!.alsoCancelled) : null;
    const followsAlerts = view.kind === "ready" && !moment && Boolean(LIVE_URL);
    // An old copy of the alerts (the service says the feed is late, the connection is lost, or it is this device's) says
    // how old, as the hero's eyebrow says it of its times, and can't show the OK mark (#157).
    const alertsOld = lineAlerts?.view && lineAlerts.stale ? { asOf: lineAlerts.asOf, cached: lineAlerts.cached, now: clock } : undefined;
    const status = followsAlerts && lineAlerts?.view ? view.loaded.m.routeStatus(lineAlerts.view.alerts, view.loaded.pair, [Number(t.train), ...(t.alsoLeaving ?? []).map((r) => Number(r.train))], alertsOld) : null;
    // The strip's two lines are held from the hero's first paint, so the tip under it never moves (#135; StatusStrip's
    // lines are one line each and routeStatus always fills the second, so the strip is always that height): "Checking…" until the
    // alerts arrive, and if the service can't be reached and the device has no copy, a line saying so (the strip
    // replaces it if the service answers later). A div, not a p: Preact would reuse the "Finding the next train…"
    // paragraph for it and move that from the top of the page, a layout shift.
    const held = followsAlerts && !status ? (!lineAlerts || lineAlerts.status === "connecting" ? "Checking 511 for alerts…" : "Can't reach 511's alerts right now.") : null;
    return (
      <>
        <SavedTrip
          {...t}
          // A replay is real 511 data, but not about now: illustrative.
          source={t.source !== "live" ? t.source : live?.source === "replay" ? "illustrative" : undefined}
          sourceDetail={t.source !== "live" || live?.source === "replay" ? undefined : live?.cached ? "Times are the published timetable." : "Times are the published timetable; delays are from 511."}
          // A moment set with ?at isn't now: nothing live is asked for, and the line under the card says so.
          live={moment ? null : <PageSources of="hero" live={live} alerts={lineAlerts} used={Boolean(showLive)} align="end" />}
          now={now}
          // From 960px the board beside the hero lists these trains with their destinations (docs/screens/now.md › The hero).
          alsoLeavingClassName={s.alsoNarrow}
          remind={remind}
        />
        <a className={s.onMap} href={`/map/?train=${t.train}`}>See the {t.train} on the map</a>
        {/* Under the hero, in the order they can arrive, so what comes later never pushes what is already placed (#114):
            the route status (its line held from the start, the line-wide alerts filling it), the tip (from the schedule, or when 511 makes the hero late),
            then the line about where the delays came from. */}
        {view.kind === "page" ? below : null}
        {status ? <StatusStrip {...status} href="/alerts" /> : held ? <div className={s.stripWait} role="status">{held}</div> : null}
        {tip ? <TipCard tip={tip} to={name(view.kind === "ready" ? view.loaded.pair.to : saved.to)} /> : null}
        {/* Only what the card's own source line doesn't say: a replay, or this device's last copy. */}
        {showLive && (live!.cached || live!.source === "replay") ? (
          <p className={s.fresh}>
            <span>{live!.cached ? "Last live times on this device; the live service can't be reached." : "Delays from a replayed 511 recording (illustrative), on its clock."}</span>
          </p>
        ) : null}
        {moment && !(SCENARIO && trip && moment.getTime() === new Date(trip.now).getTime()) ? (
          <p className={s.moment}>Moment set with ?at: {moment.toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
        ) : null}
        <Toast toast={toast} onDismiss={dismissToast} />
      </>
    );
  }
  return <Empty reason={view.reason} pair={pair} saved={saved} stations={stations} name={name} Fields={Fields} onSave={(p) => { keep(KEY, JSON.stringify(p)); show(p, moment); }} />;
}

const Service = ({ s: x }: { s: string }) => <>{x[0]!.toUpperCase() + x.slice(1)}</>;
const At = ({ t }: { t: string }) => <span className={s.mono}>{fmt12(t)}</span>;

/** The tip under the hero (`lib/hero.ts` `tipFor`); the page renders it too, for the scenario. */
export function TipCard({ tip, to }: { tip: Tip; to: string }) {
  const b = tip.kind === "later" ? null : tip.backup;
  const backup = b ? <>The {fmt12(b.departs)} <Service s={b.service} /> gets you to {to}{b.first ? " first" : ""}, around <At t={b.arrives} />{b.delayed ? " with today's delay" : ""}.</> : null;
  return (
    <aside className={`card ${s.tip}`} aria-label="Tip">
      <p>
        {tip.kind === "later"
          ? <>The {fmt12(tip.backup.departs)} <Service s={tip.backup.service} /> leaves after the {fmt12(tip.hero)} and gets you to {to} first, around <At t={tip.backup.arrives} />{tip.backup.delayed ? " with today's delay" : ""}.</>
          : tip.kind === "cancelled"
            ? <>The {fmt12(tip.hero)} is cancelled. {backup}</>
            : tip.backup
              ? <>The {fmt12(tip.hero)} is {tip.lateBy} min late. {backup}</>
              : <>The {fmt12(tip.hero)} is {tip.lateBy} min late and still gets you to {to} first, around <At t={tip.heroArrives} />.</>}
      </p>
    </aside>
  );
}

function Empty({ reason, why, pair, saved, stations, name, Fields, onSave }: { reason: "none" | "no-trains" | "offline"; why?: WhyNone | null; pair: Pair | null; saved: Pair; stations: Props["stations"]; name: (id: string) => string; Fields: Fields | null; onSave: (p: Pair) => void }) {
  // Empty is drawn only after hydration (the server's HTML holds the loading card), so the fields are the kit's pickers
  // from the start; the native selects the picker falls back to are for the pickers' own failure.
  const [chosen, setChosen] = useState<Pair>(pair ?? saved);
  const save = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (chosen.from !== chosen.to) onSave(chosen);
  };
  const title = reason === "none" ? "Save the trip you ride most"
    : reason === "offline" ? `Can't load the timetable for ${name(pair!.from)} → ${name(pair!.to)}`
    : why?.title ?? `No trains from ${name(pair!.from)} to ${name(pair!.to)}`;
  const body = reason === "none" ? "Pick two stations. Caltrip keeps them on this device, no account."
    : reason === "offline" ? "You seem to be offline. Pick the trip again when you're back online."
    : `${why ? `${why.body} From the published timetable. ` : ""}Pick another pair.`;
  return (
    <EmptyState
      headingLevel={1}
      title={title}
      body={body}
      action={Fields ? <form className={s.picker} action="/plan" method="get" onSubmit={save}>
        <Fields stations={stations} pair={chosen} onChange={setChosen} hydrated />
        <Button type="submit" variant="primary">Save this trip</Button>
      </form> : undefined}
    />
  );
}
