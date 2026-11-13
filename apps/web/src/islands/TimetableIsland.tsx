import { useEffect, useState } from "react";
import { Button, Checkbox, Icon, OfflineBanner, SegmentedControl, Timetable, type TimetableRow } from "@caltrip/ui";
import { StationBar, noDirect, type Pair } from "../components/StationBar";
import s from "./TimetableIsland.module.css";

type Props = {
  /** Today's rows for the default pair (40 min back to 3 h ahead), tracks inside the live window. */
  rows: TimetableRow[];
  /** The default pair's whole weekend day, from the schedule, rendered at build time. */
  weekend: TimetableRow[];
  /** The weekend day shown: "2026-10-24" and "Saturday, Oct 24". */
  weekendDate: string;
  weekendLabel: string;
  /** Trains with a /ride page. */
  rides: number[];
  pair: Pair;
  stations: { id: string; name: string }[];
  now: string;
  timeZone: string;
  nowLabel: string;
};

/** Two-station timetable, weekday or weekend, saved for offline use by the service worker. */
export default function TimetableIsland({ rows, weekend, weekendDate, weekendLabel, rides, pair: initial, stations, now, timeZone, nowLabel }: Props) {
  const [pair, setPair] = useState<Pair>(initial);
  const [data, setData] = useState<{ weekday: TimetableRow[]; weekend: TimetableRow[] } | "loading" | "offline">({ weekday: rows, weekend });
  const [day, setDay] = useState<"weekday" | "weekend">("weekday");
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saved, setSaved] = useState<"unknown" | "saving" | "saved" | "unsupported">("unknown");
  const [online, setOnline] = useState(true);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const from = q.get("from"), to = q.get("to");
    if (from && to && from !== to && stations.some((x) => x.id === from) && stations.some((x) => x.id === to)) show({ from, to });
    setHydrated(true);
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    if (!("serviceWorker" in navigator) || !("caches" in window)) setSaved("unsupported");
    else {
      setSaved("saving");
      navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then(async () => {
        const urls = [location.pathname, ...performance.getEntriesByType("resource").map((e) => e.name)]
          .filter((u) => new URL(u, location.href).origin === location.origin);
        const cache = await caches.open("caltrip-v1");
        await cache.addAll([...new Set(urls)]);
        setSaved("saved");
      }).catch(async () => setSaved((await caches.match(location.pathname, { ignoreVary: true })) ? "saved" : "unsupported"));
    }
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  function show(p: Pair) {
    setPair(p);
    if (p.from === initial.from && p.to === initial.to) return setData({ weekday: rows, weekend });
    setData("loading");
    // Loaded only for another pair: the default page needs none of it.
    import("../lib/trips").then((m) => m.timetableFor(p, now, weekendDate, rides)).then(setData, () => setData("offline"));
  }
  const update = (next: Pair) => {
    show(next);
    history.replaceState(null, "", `/timetable?from=${next.from}&to=${next.to}`);
  };

  const isDefault = pair.from === initial.from && pair.to === initial.to;
  const from = name(pair.from), to = name(pair.to);
  // A plain line, not EmptyState: it keeps this page inside the script budget (docs/adr/0002-island-runtime.md).
  const none = (when: string) => <p className={s.status}>No trains from {from} to {to} {when}. {noDirect(pair)}</p>;
  return (
    <div className={s.root}>
      <OfflineBanner offline={!online} text={`timetable from Thu 22, last live times ${nowLabel}`} />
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
          items={[{ id: "weekday", label: "Weekday", controls: "tt-weekday" }, { id: "weekend", label: "Weekend", controls: "tt-weekend" }]} />
        <Checkbox label="Fastest only" className={s.fastest} checked={fastest} onChange={setFastest} />
      </div>
      {typeof data === "string" ? (
        <p className={s.status} role="status">{data === "loading" ? `Loading the timetable from ${from}…` : `Can't load the timetable from ${from}: you seem to be offline. San Francisco to Palo Alto is saved on this device.`}</p>      ) : (
        <>
          <div id="tt-weekday" role="tabpanel" aria-label="Weekday" className="ct-nojs-show" hidden={day !== "weekday"}>
            {data.weekday.length
              ? <Timetable rows={data.weekday} now={new Date(now)} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, today`} showTracks={isDefault} />
              : none("in the next three hours")}
          </div>
          <div id="tt-weekend" role="tabpanel" aria-label="Weekend" className="ct-nojs-show" hidden={day !== "weekend"}>
            {data.weekend.length
              ? <Timetable rows={data.weekend} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, ${weekendLabel}`} />
              : none(`on ${weekendLabel}`)}
          </div>
        </>
      )}
    </div>
  );
}
