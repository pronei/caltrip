import { useEffect, useState } from "react";
import { Button, Checkbox, Icon, SegmentedControl, Timetable, type TimetableRow } from "@caltrip/ui";
import { StationBar, type BarStation } from "../components/StationBar";
import type { Pair, WhyNone } from "../lib/no-direct";
import { useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import s from "./TimetableIsland.module.css";

type Props = {
  /** The default pair's whole weekday, from the schedule, rendered at build time: true all day, and what the page shows until it knows the day. */
  rows: TimetableRow[];
  /** Scenario: today's rows for the default pair (from 40 min back), tracks inside the live window. */
  today?: TimetableRow[];
  /** The default pair's whole weekend day, from the schedule, rendered at build time. */
  weekend: TimetableRow[];
  /** The weekend day shown: "2026-10-24" and "Saturday, Oct 24". */
  weekendDate: string;
  weekendLabel: string;
  /** Trains with a /ride page. */
  rides: number[];
  pair: Pair;
  stations: BarStation[];
  /** Scenario: its moment. Otherwise absent: the island reads the clock after hydration. */
  now?: string;
  timeZone: string;
};

type Tab = "today" | "weekday" | "weekend";
type Data = { today?: TimetableRow[]; weekday: TimetableRow[]; weekend: TimetableRow[]; weekdayLabel?: string; weekendLabel: string; why?: WhyNone; pair: string };

const key = (p: Pair) => `${p.from}-${p.to}`;
const allLocal = (rows: TimetableRow[] | undefined) => Boolean(rows?.length) && rows!.every((r) => r.service === "local");

/**
 * Two-station timetable: the rest of today, the whole weekday and the whole weekend day, each a tab on any day. Saved
 * for offline use by the service worker.
 */
export default function TimetableIsland({ rows, today, weekend, weekendDate, weekendLabel, rides, pair: initial, stations, now: scenarioNow, timeZone }: Props) {
  const scenario = SCENARIO && scenarioNow ? scenarioNow : null;
  const [pair, setPair] = useState<Pair>(initial);
  // Without the scenario the island knows today once it has the clock, and the weekend is then the coming one.
  const clock = useNow(null, 60_000);
  const now = scenario ?? clock?.toISOString() ?? null;
  const built: Data = { today, weekday: rows, weekend, weekendLabel, pair: key(initial) };
  const [data, setData] = useState<Data | "loading" | "offline">(built);
  /** The tab the rider chose; until then Today, or Weekdays while today isn't known (the build's rows are a weekday's). */
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  /** The default pair's file can't be had: the build's two days stay, and Today says why it is empty. */
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<"unknown" | "saving" | "saved" | "unsupported">("unknown");
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const from = q.get("from"), to = q.get("to");
    if (from && to && from !== to && stations.some((x) => x.id === from) && stations.some((x) => x.id === to)) setPair({ from, to });
    setHydrated(true);
    // Base.astro registers the service worker, which keeps this page; say so once it has.
    if (!("serviceWorker" in navigator) || !("caches" in window)) setSaved("unsupported");
    else {
      setSaved("saving");
      const check = () => caches.match("/timetable/").then((hit) => setSaved(hit ? "saved" : navigator.onLine ? "saving" : "unsupported"), () => setSaved("unsupported"));
      check();
      addEventListener("caltrip:saved", check);
      // The worker keeps the page as it installs; look again once it has had the chance.
      const t = setTimeout(check, 3000);
      return () => { clearTimeout(t); removeEventListener("caltrip:saved", check); };
    }
  }, []);
  // Today's rows for the pair once the clock is known (and each minute), or the scenario's for another pair.
  const minute = now ? Math.floor(new Date(now).getTime() / 60_000) : null;
  useEffect(() => {
    if (!hydrated || !now) return;
    if (scenario && key(pair) === key(initial)) return setData(built);
    // Another pair's rows would be wrong under this pair's names: say it is loading. The same pair's rows (the build's
    // whole weekday, or the last minute's) stay on screen until today's replace them, so nothing moves twice (#95).
    // An answer for a pair the rider has since left is dropped.
    let left = false;
    const k = key(pair);
    if (typeof data === "string" || data.pair !== k) setData("loading");
    // Loaded after hydration: the page's first script carries none of it.
    import("../lib/trips").then((m) => {
      const w = scenario ? { date: weekendDate, label: weekendLabel } : m.weekendFrom(now, timeZone);
      return m.timetableFor(pair, now, w.date, rides, stations).then((r) => ({ ...r, weekendLabel: w.label, pair: k }));
    }).then((r) => { if (!left) { setData(r); setFailed(false); } }, () => { if (!left) { setFailed(true); setData((d) => (typeof d !== "string" && d.pair === k ? d : "offline")); } });
    return () => { left = true; };
  }, [hydrated, minute, pair.from, pair.to]);
  const update = (next: Pair) => {
    setPair(next);
    history.replaceState(null, "", `/timetable?from=${next.from}&to=${next.to}`);
  };

  const isDefault = key(pair) === key(initial);
  const from = name(pair.from), to = name(pair.to);
  const d = typeof data === "string" ? null : data;
  const day: Tab = chosen ?? (d && !d.today ? "weekday" : "today");
  const weekdayOf = (style: "short" | "long") => (now ? new Intl.DateTimeFormat("en-US", { weekday: style, timeZone }).format(new Date(now)) : "");
  const onWeekend = /^S/.test(weekdayOf("short"));
  // A list with only Local trains: Fastest only would leave nothing, so it is off there and the list says why.
  const local: Record<Tab, string | false | null> = {
    today: allLocal(d?.today) && (onWeekend ? "Weekend trains are all Local." : "The rest of today's trains are all Local."),
    weekday: allLocal(d?.weekday) && "Weekday trains between these stations are all Local.",
    weekend: allLocal(d?.weekend) && "Weekend trains are all Local.",
  };
  const note = (t: Tab) => (local[t] ? <p id={`tt-local-${t}`} className={`${s.status} ${s.note}`}>{local[t]}</p> : null);
  // Plain lines, not EmptyState: it keeps this page's script small (docs/adr/0002-island-runtime.md).
  const none = (when: string) => {
    const why = d?.why;
    if (!why || (why.kind === "another-day" && when !== "today")) return <p className={s.status}>No trains from {from} to {to} {when}.</p>;
    return (
      <div className={s.none}>
        <p className={s.status}>{why.title}. {why.body}</p>
        {why.legs.map((l) => <a key={l.from} href={`/timetable?from=${l.from}&to=${l.to}`}>{name(l.from)} → {name(l.to)}</a>)}
      </div>
    );
  };
  const table = (t: "weekday" | "weekend", when: string) => d![t].length
    ? <>{note(t)}<Timetable rows={d![t]} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, ${when}`} /></>
    : none(t === "weekday" ? "on weekdays" : "on weekends");
  return (
    <div className={s.root}>
      <div className={s.head}>
        <h1 className="ct-text-title">Timetable</h1>
        <div className={s.actions}>
          <span className={s.saved} aria-live="polite">
            {saved === "saved" ? <><Icon name="check" size={16} /> Saved offline</>
              : saved === "saving" ? <><Icon name="download" size={16} /> Saving for offline…</>
              : saved === "unsupported" ? "Can't save offline here" : null}
          </span>
          <Button variant="secondary" size="sm" className="ct-js-only" onClick={() => print()} aria-label="Download PDF" icon={<Icon name="download" size={20} />}>PDF</Button>
        </div>
      </div>
      <StationBar stations={stations} pair={pair} onChange={update} action="/timetable" hydrated={hydrated} />
      <div className={s.bar}>
        <SegmentedControl className="ct-js-only" label="Schedule" value={day} onChange={(id) => setChosen(id as Tab)}
          items={[
            { id: "today", label: d?.today && now ? `Today · ${weekdayOf("short")}` : "Today", controls: "tt-today" },
            { id: "weekday", label: "Weekdays", controls: "tt-weekday" },
            { id: "weekend", label: "Weekends", controls: "tt-weekend" },
          ]} />
        <Checkbox label="Fastest only" className={s.fastest} checked={fastest && !local[day]} disabled={hydrated && Boolean(local[day])} aria-describedby={local[day] ? `tt-local-${day}` : undefined} onChange={setFastest} />
      </div>
      {typeof data === "string" ? (
        <p className={s.status} role="status">{data === "loading" ? `Loading the timetable from ${from}…` : `Can't load the timetable from ${from}: you seem to be offline. San Francisco to Palo Alto is saved on this device.`}</p>
      ) : (
        <>
          <div id="tt-today" role="tabpanel" aria-label="Today" className={s.panel} hidden={day !== "today"}>
            {!data.today ? <p className={s.status} role="status">{failed ? "Can't load today's trains: you seem to be offline. Weekdays and Weekends are saved on this device." : "Loading today's trains…"}</p>
              : data.today.length && now
                ? <>{note("today")}<Timetable rows={data.today} now={new Date(now)} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, today, ${weekdayOf("long")}`} showTracks={Boolean(scenario) && isDefault} /></>
                : none("today")}
          </div>
          <div id="tt-weekday" role="tabpanel" aria-label="Weekdays" className={`${s.panel} ct-nojs-show`} hidden={day !== "weekday"}>
            {table("weekday", data.weekdayLabel ?? "weekdays")}
          </div>
          <div id="tt-weekend" role="tabpanel" aria-label="Weekends" className="ct-nojs-show" hidden={day !== "weekend"}>
            {table("weekend", data.weekendLabel)}
          </div>
        </>
      )}
    </div>
  );
}
