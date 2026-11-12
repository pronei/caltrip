import { useEffect, useState } from "react";
import { Button, Checkbox, EmptyState, Icon, OfflineBanner, SegmentedControl, Timetable, type TimetableRow } from "@caltrip/ui";
import { StationBar, type Pair } from "../components/StationBar";
import s from "./TimetableIsland.module.css";

type Props = {
  /** Today's rows for the default pair, tracks inside the live window. */
  rows: TimetableRow[];
  pair: Pair;
  stations: { id: string; name: string }[];
  now: string;
  timeZone: string;
  nowLabel: string;
};

/** Two-station timetable, weekday or weekend, saved for offline use by the service worker. */
export default function TimetableIsland({ rows, pair: initial, stations, now, timeZone, nowLabel }: Props) {
  const [pair, setPair] = useState<Pair>(initial);
  const [day, setDay] = useState<"weekday" | "weekend">("weekday");
  const [fastest, setFastest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saved, setSaved] = useState<"unknown" | "saving" | "saved" | "unsupported">("unknown");
  const [online, setOnline] = useState(true);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const from = q.get("from"), to = q.get("to");
    if (from && to && from !== to && stations.some((x) => x.id === from) && stations.some((x) => x.id === to)) setPair({ from, to });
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
  const update = (next: Pair) => {
    setPair(next);
    history.replaceState(null, "", `/timetable?from=${next.from}&to=${next.to}`);
  };

  const isDefault = pair.from === initial.from && pair.to === initial.to;
  const from = name(pair.from), to = name(pair.to);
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
      {!isDefault ? (
        <EmptyState title={`No trains in the prototype for ${from} → ${to}`} body="This page carries the weekday evening San Francisco → Palo Alto trains."
          action={<Button variant="secondary" href="/timetable" onClick={(e) => { e.preventDefault(); update(initial); }}>Show that timetable</Button>} />
      ) : (
        <>
          <div id="tt-weekday" role="tabpanel" aria-label="Weekday" className="ct-nojs-show" hidden={day !== "weekday"}>
            <Timetable rows={rows} now={new Date(now)} timeZone={timeZone} from={from} to={to} caption={`${from} to ${to}, today`} showTracks />
          </div>
          <div id="tt-weekend" role="tabpanel" aria-label="Weekend" className="ct-nojs-show" hidden={day !== "weekend"}>
            <EmptyState headingLevel={2} title="Weekend timetable is not in the prototype"
              body={`This page carries the weekday evening trains from ${from} to ${to}. Weekend times are in the published schedule but not on this page yet.`} />
          </div>
        </>
      )}
    </div>
  );
}
