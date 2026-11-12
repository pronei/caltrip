import { useEffect, useState } from "react";
import { Button } from "@caltrip/ui";
import { CheckboxStub } from "../stubs/CheckboxStub";
import { EmptyStateStub } from "../stubs/EmptyStateStub";
import { IconStub } from "../stubs/IconStub";
import { OfflineBannerStub } from "../stubs/OfflineBannerStub";
import { SegmentedControlStub } from "../stubs/SegmentedControlStub";
import { TimetableStub, type TimetableRow } from "../stubs/TimetableStub";
import s from "./TimetableIsland.module.css";

type Props = { rows: TimetableRow[]; now: string; timeZone: string; from: string; to: string; nowLabel: string };

/** Two-station timetable, weekday or weekend, saved for offline use by the service worker. */
export default function TimetableIsland({ rows, now, timeZone, from, to, nowLabel }: Props) {
  const [day, setDay] = useState<"weekday" | "weekend">("weekday");
  const [fastest, setFastest] = useState(false);
  const [saved, setSaved] = useState<"unknown" | "saving" | "saved" | "unsupported">("unknown");
  const [online, setOnline] = useState(true);

  useEffect(() => {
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

  return (
    <div className={s.root}>
      {!online ? <OfflineBannerStub>{`Offline · timetable from Thu 22, last live times ${nowLabel}`}</OfflineBannerStub> : null}
      <div className={s.bar}>
        <SegmentedControlStub className="ct-js-only" label="Schedule" value={day} onChange={(id) => setDay(id as "weekday" | "weekend")}
          items={[{ id: "weekday", label: "Weekday", controls: "tt-weekday" }, { id: "weekend", label: "Weekend", controls: "tt-weekend" }]} />
        <CheckboxStub label="Fastest only" className={s.fastest} checked={fastest} onChange={(e) => setFastest(e.target.checked)} />
      </div>
      <div id="tt-weekday" role="tabpanel" aria-label="Weekday" className="ct-nojs-show" hidden={day !== "weekday"}>
        <TimetableStub rows={rows} now={now} timeZone={timeZone} from={from} to={to} />
      </div>
      <div id="tt-weekend" role="tabpanel" aria-label="Weekend" className="ct-nojs-show" hidden={day !== "weekend"}>
        <EmptyStateStub headingLevel={2} title="Weekend timetable is not in the prototype"
          body={`This page carries the weekday evening trains from ${from} to ${to}. Weekend times are in the published schedule but not on this page yet.`} />
      </div>
      <div className={s.actions}>
        <span className={s.saved} aria-live="polite">
          {saved === "saved" ? <><IconStub name="check" size={16} /> Saved offline</>
            : saved === "saving" ? <><IconStub name="download" size={16} /> Saving for offline…</>
            : saved === "unsupported" ? "This browser can't save it offline" : null}
        </span>
        <Button variant="secondary" size="sm" className="ct-js-only" onClick={() => print()} icon={<IconStub name="download" size={20} />}>Download PDF</Button>
      </div>
    </div>
  );
}
