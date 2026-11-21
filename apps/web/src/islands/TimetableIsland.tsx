import { useEffect, useState } from "react";
import { Button, Checkbox, Icon, SegmentedControl, Timetable, type TimetableRow } from "@caltrip/ui";
import { StationBar, type BarStation } from "../components/StationBar";
import { noDirect, type Pair } from "../lib/no-direct";
import { useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import s from "./TimetableIsland.module.css";

type Props = {
  /**
   * Scenario: today's rows for the default pair (40 min back to 3 h ahead), tracks inside the live window.
   * Otherwise a typical weekday's whole timetable, true all day; after hydration the island shows today's.
   */
  rows: TimetableRow[];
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

/** Two-station timetable, weekday or weekend, saved for offline use by the service worker. */
export default function TimetableIsland({ rows, weekend, weekendDate, weekendLabel, rides, pair: initial, stations, now: scenarioNow, timeZone }: Props) {
  const scenario = SCENARIO && scenarioNow ? scenarioNow : null;
  const [pair, setPair] = useState<Pair>(initial);
  // Without the scenario the first tab is "today" once the clock is known, and the weekend is the coming one.
  const clock = useNow(null, 60_000);
  const now = scenario ?? clock?.toISOString() ?? null;
  const [weekendDay, setWeekendDay] = useState({ date: weekendDate, label: weekendLabel });
  const [data, setData] = useState<{ weekday: TimetableRow[]; weekend: TimetableRow[]; today: boolean; pair?: string } | "loading" | "offline">({ weekday: rows, weekend, today: Boolean(scenario), pair: `${initial.from}-${initial.to}` });
  const [day, setDay] = useState<"weekday" | "weekend">("weekday");
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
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
    if (scenario && pair.from === initial.from && pair.to === initial.to) return setData({ weekday: rows, weekend, today: true });
    // Another pair's rows would be wrong under this pair's names: say it is loading. The same pair's rows (the build's
    // whole weekday, or the last minute's) stay on screen until today's replace them, so nothing moves twice (#95).
    const key = `${pair.from}-${pair.to}`;
    if (typeof data === "string" || data.pair !== key) setData("loading");
    // Loaded after hydration: the page's first script carries none of it.
    import("../lib/trips").then((m) => {
      const w = scenario ? { date: weekendDate, label: weekendLabel } : m.weekendFrom(now, timeZone);
      setWeekendDay(w);
      return m.timetableFor(pair, now, w.date, rides);
    }).then((r) => setData({ ...r, today: true, pair: key }), () => setData((d) => (typeof d !== "string" && d.pair === key ? d : "offline")));
  }, [hydrated, minute, pair.from, pair.to]);
  const update = (next: Pair) => {
    setPair(next);
    history.replaceState(null, "", `/timetable?from=${next.from}&to=${next.to}`);
  };

  const isDefault = pair.from === initial.from && pair.to === initial.to;
  const from = name(pair.from), to = name(pair.to);
  // A plain line, not EmptyState: it keeps this page inside the script budget (docs/adr/0002-island-runtime.md).
  const none = (when: string) => <p className={s.status}>No trains from {from} to {to} {when}. {noDirect(pair)}</p>;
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
        <SegmentedControl className="ct-js-only" label="Schedule" value={day} onChange={(id) => setDay(id as "weekday" | "weekend")}
          items={[{ id: "weekday", label: typeof data !== "string" && data.today && !scenario ? "Today" : "Weekday", controls: "tt-weekday" }, { id: "weekend", label: "Weekend", controls: "tt-weekend" }]} />
        <Checkbox label="Fastest only" className={s.fastest} checked={fastest} onChange={setFastest} />
      </div>
      {typeof data === "string" ? (
        <p className={s.status} role="status">{data === "loading" ? `Loading the timetable from ${from}…` : `Can't load the timetable from ${from}: you seem to be offline. San Francisco to Palo Alto is saved on this device.`}</p>      ) : (
        <>
          <div id="tt-weekday" role="tabpanel" aria-label={data.today && !scenario ? "Today" : "Weekday"} className={`${s.panel} ct-nojs-show`} hidden={day !== "weekday"}>
            {data.weekday.length
              ? data.today && now
                // Keyed: today's table replaces the build's whole weekday rather than moving its rows (#95).
                ? <Timetable key="today" rows={data.weekday} now={new Date(now)} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, today`} showTracks={Boolean(scenario) && isDefault} />
                : <Timetable key="weekdays" rows={data.weekday} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, weekdays`} />
              : none(data.today ? "in the next three hours" : "on weekdays")}
          </div>
          <div id="tt-weekend" role="tabpanel" aria-label="Weekend" className="ct-nojs-show" hidden={day !== "weekend"}>
            {data.weekend.length
              ? <Timetable rows={data.weekend} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, ${weekendDay.label}`} />
              : none(`on ${weekendDay.label}`)}
          </div>
        </>
      )}
    </div>
  );
}
