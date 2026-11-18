import { useEffect, useState } from "react";
import { AlertCard, LiveDot, Provenance } from "@caltrip/ui";
import type { AlertsView, LiveAlert } from "@caltrip/data/live/browser";
import { alertTopic, announceCount, groupAlerts, whereLabel } from "../lib/alerts";
import { ageSeconds, useLive, useNow } from "../lib/live";
import type { Pair } from "../lib/trips";
import s from "./AlertsIsland.module.css";

type Props = { saved: Pair; names: Record<string, string> };

const TZ = "America/Los_Angeles";
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
const fmtClock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const dated = (a: LiveAlert) => (a.severity === "planned" ? `Starts ${fmtDate(a.startsAt)}` : a.endsAt ? `Through ${fmtDate(a.endsAt)}` : undefined);
const HOUR = 3_600_000;

/**
 * Every alert on the line from 511's service-alerts feed, through the live service's alerts topic: the ones on the
 * rider's saved trip (either station, a train serving the pair in the next three hours, or the whole line), then the
 * rest that are current, then planned work. Each card says where it applies. Built only when the site has a live
 * service; without one the page says so.
 */
export default function AlertsIsland({ saved, names }: Props) {
  const [pair, setPair] = useState<Pair | null>(null);
  useEffect(() => {
    let p = saved;
    try { const v = JSON.parse(localStorage.getItem("caltrip.savedTrip") ?? "null"); if (v && names[v.from] && names[v.to]) p = v; } catch { /* the default */ }
    setPair(p);
  }, []);
  const live = useLive<AlertsView>(pair ? "alerts" : null);
  const now = useNow(live, 30_000);
  // The trains serving the pair soon, on the service's clock (a replay's evening in dev). Until they load (or if the
  // schedule can't), stations and the whole line still match.
  const [trains, setTrains] = useState<number[]>([]);
  const hour = now ? Math.floor(now.getTime() / HOUR) : null;
  useEffect(() => {
    if (!pair || hour === null) return;
    // A lazy chunk: the pair queries and the schedule fetch stay out of the page's first script.
    import("../lib/hero").then((h) => h.loadPairTrains(pair, now!)).then(setTrains, () => {});
  }, [pair?.from, pair?.to, hour]);

  const view = live?.view ?? null;
  const groups = view && pair ? groupAlerts(view.alerts, pair, trains) : null;
  useEffect(() => { if (groups && !live?.cached) announceCount(groups.mine.length); }, [groups?.mine.length, live?.cached]);

  if (!pair || !live || (!view && live.status === "connecting")) return <p className={`${s.status} ct-js-only`} role="status">Loading alerts from 511…</p>;
  if (!view || !groups) {
    return (
      <p className={s.status} role="status">
        Can't reach Caltrip's live service right now, and this device has no recent copy of 511's alerts. Current alerts are on <a href="https://www.caltrain.com" rel="external">caltrain.com</a>.
      </p>
    );
  }

  const name = (id: string) => names[id] ?? id;
  const age = ageSeconds(live, now);
  const checked = live.asOf ? `Last checked ${fmtClock(live.asOf)}` : null;
  const sections = [
    { key: "mine", title: "On your trips", note: `${name(pair.from)} → ${name(pair.to)}`, list: groups.mine },
    { key: "line", title: "Across the line", list: groups.line },
    { key: "planned", title: "Planned", list: groups.planned },
  ];
  const from = live.source === "replay" ? "a replayed 511 recording" : "511";

  return (
    <div className={s.root}>
      {view.alerts.length === 0 ? (
        <section className={`${s.empty} ct-arrive`} aria-labelledby="g-none">
          <h2 id="g-none" className="ct-text-heading">No alerts from {live.source === "replay" ? "this 511 recording" : "511"} right now</h2>
          <p>Nothing on your trip ({name(pair.from)} → {name(pair.to)}), across the line or planned.{checked ? ` ${checked}.` : ""}</p>
        </section>
      ) : (
        sections.map((g) => (
          <section key={g.key} className={s.group} aria-labelledby={`g-${g.key}`}>
            <h2 id={`g-${g.key}`} className="ct-text-heading">{g.title}{g.note ? <span className={s.note}> · {g.note}</span> : null}</h2>
            {g.list.length ? (
              <ul className={s.list}>
                {g.list.map((a) => (
                  <li key={a.id} className="ct-arrive">
                    <AlertCard severity={a.severity} label={alertTopic(a)} title={a.title} body={a.body} impact={a.impact} affectsYou={g.key === "mine"}
                      when={[whereLabel(a, name), dated(a)].filter(Boolean).join(" · ")} href={a.href} />
                  </li>
                ))}
              </ul>
            ) : <p className={s.none}>{g.key === "mine" ? "Nothing on your trip right now." : "Nothing here right now."}</p>}
          </section>
        ))
      )}
      <div className={s.foot}>
        {age !== null ? <LiveDot ageSeconds={age} stale={live.stale} /> : null}
        <Provenance
          source={live.source === "replay" ? "illustrative" : "live"}
          asOf={live.asOf ? new Date(live.asOf) : undefined}
          now={now ?? undefined}
          detail={live.cached
            ? `This device's last copy of ${from}'s alerts, not current: Caltrip's live service can't be reached. caltrain.com has the current ones.`
            : live.stale ? `Every alert on the line from ${from}'s service-alerts feed, but it hasn't updated when it should have, so there may be newer ones.`
            : `Every alert on the line, from ${from}'s service-alerts feed.`}
        />
      </div>
    </div>
  );
}
