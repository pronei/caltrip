import { useEffect, useState, type ReactNode } from "react";
import { Button, EmptyState, SavedTrip } from "@caltrip/ui";
import { noDirect, type Pair } from "../components/StationBar";
import type { Hero } from "../lib/hero";
import s from "./SavedTripIsland.module.css";

const KEY = "caltrip.savedTrip";
type Props = {
  /** The hero the page rendered for the default pair at the scenario's moment, with `now` as an ISO string. */
  trip: Hero["trip"] & { now: string; ageSeconds?: number };
  saved: Pair;
  stations: { id: string; name: string }[];
  /** Trains with a /ride page. */
  rides: number[];
  /** Static HTML from the page (the tip and the route status), shown under the hero only with the page's own trip. */
  tip?: ReactNode;
};
type View = { kind: "page" } | { kind: "loading" } | { kind: "hero"; hero: Hero; at: Date } | { kind: "empty"; reason: "none" | "no-trains" | "offline" };

/**
 * The Now hero: the rider's one saved trip, kept in localStorage. The server HTML shows the default pair at the
 * scenario's moment. Another pair, or a moment set with ?at=<ISO> (for late-night screenshots), is worked out here
 * from the origin's schedule file.
 */
export default function SavedTripIsland({ trip, saved, stations, rides, tip }: Props) {
  const [pair, setPair] = useState<Pair | null>(saved);
  const [view, setView] = useState<View>({ kind: "page" });
  const [moment, setMoment] = useState<Date | null>(null);
  const [reminded, setReminded] = useState(false);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  const show = (p: Pair | null, at: Date | null) => {
    setPair(p);
    if (!p) return setView({ kind: "empty", reason: "none" });
    if (!at && p.from === saved.from && p.to === saved.to) return setView({ kind: "page" });
    setView({ kind: "loading" });
    const when = at ?? new Date(trip.now);
    // Loaded only for another pair or moment: the default page needs none of it.
    import("../lib/hero").then((m) => m.loadHero(p, when, name, rides)).then((hero) => {
      setView(hero ? { kind: "hero", hero, at: when } : { kind: "empty", reason: "no-trains" });
    }, () => setView({ kind: "empty", reason: "offline" }));
  };

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("trip") === "none") localStorage.removeItem(KEY);
    else if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(saved)); // the prototype rider
    let p: Pair | null = null;
    try { p = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* treat as no trip */ }
    const at = q.get("at") ? new Date(q.get("at")!) : null;
    const valid = at && !Number.isNaN(at.getTime()) ? at : null;
    setMoment(valid);
    show(p && stations.some((x) => x.id === p.from) && stations.some((x) => x.id === p.to) ? p : null, valid);
  }, []);
  useEffect(() => {
    if (view.kind === "page" || view.kind === "hero") setReminded(localStorage.getItem(`caltrip.remind.${current().train}`) === "1");
  }, [view]);

  const current = () => (view.kind === "hero" ? view.hero.trip : trip);
  if (view.kind === "loading") return <p className={`card ${s.loading}`} role="status">Loading the timetable for {name(pair!.from)} → {name(pair!.to)}…</p>;
  if (view.kind === "page" || view.kind === "hero") {
    const t = current();
    return (
      <>
        <SavedTrip
          {...t}
          now={view.kind === "hero" ? view.at : new Date(trip.now)}
          reminded={reminded}
          onRemind={() => { const next = !reminded; setReminded(next); localStorage.setItem(`caltrip.remind.${t.train}`, next ? "1" : "0"); }}
        />
        {view.kind === "page" ? tip : null}
        {moment ? <p className={s.moment}>Moment set with ?at: {moment.toLocaleString("en-US", { timeZone: trip.timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p> : null}
      </>
    );
  }

  const save = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = { from: String(f.get("from")), to: String(f.get("to")) };
    if (next.from === next.to) return;
    localStorage.setItem(KEY, JSON.stringify(next));
    show(next, moment);
  };
  const title = view.reason === "none" ? "Save the trip you ride most"
    : view.reason === "offline" ? `Can't load the timetable for ${name(pair!.from)} → ${name(pair!.to)}`
    : `No trains from ${name(pair!.from)} to ${name(pair!.to)}`;
  const body = view.reason === "none" ? "Pick two stations. Caltrip keeps them on this device, no account."
    : view.reason === "offline" ? "You seem to be offline. Pick the trip again when you're back online."
    : `${noDirect(pair!)} Pick another pair.`;
  return (
    <EmptyState
      headingLevel={1}
      title={title}
      body={body}
      action={<form className={s.picker} action="/plan" method="get" onSubmit={save}>
        <label className={s.field}><span className="ct-text-label">From</span>
          <select name="from" defaultValue={pair?.from ?? saved.from} className={s.select}>{stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <label className={s.field}><span className="ct-text-label">To</span>
          <select name="to" defaultValue={pair?.to ?? saved.to} className={s.select}>{stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <Button type="submit" variant="primary">Save this trip</Button>
      </form>}
    />
  );
}
