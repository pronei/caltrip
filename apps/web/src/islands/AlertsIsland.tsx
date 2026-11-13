import { useEffect, useState } from "react";
import { AlertCard, LiveDot, Provenance } from "@caltrip/ui";
import type { LiveAlert, StationView } from "@caltrip/data/live/browser";
import { ageSeconds, useLive, useNow } from "../lib/live";
import type { Pair } from "../lib/trips";

type Props = { saved: Pair; names: Record<string, string> };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
const when = (a: LiveAlert) => (a.severity === "planned" ? `Starts ${fmtDate(a.startsAt)}` : a.endsAt ? `Through ${fmtDate(a.endsAt)}` : undefined);

/**
 * Alerts from 511's service-alerts feed, through the live service: the ones touching the rider's saved trip's
 * stations or trains, then the rest of the line, then planned work. Built only when the site has a live service;
 * without one the page says where alerts are.
 */
export default function AlertsIsland({ saved, names }: Props) {
  const [pair, setPair] = useState<Pair | null>(null);
  useEffect(() => {
    let p = saved;
    try { const v = JSON.parse(localStorage.getItem("caltrip.savedTrip") ?? "null"); if (v && names[v.from] && names[v.to]) p = v; } catch { /* the default */ }
    setPair(p);
  }, []);
  const live = useLive<StationView>(pair?.from ?? null);
  const now = useNow(live, 30_000);
  if (!pair || !live) return <p className="ct-js-only" role="status">Loading alerts from 511…</p>;
  if (!live.view) {
    return <p role="status">{live.status === "connecting" ? "Loading alerts from 511…" : "Can't reach the live service right now, so there are no alerts to show. caltrain.com has the current ones."}</p>;
  }
  const alerts = live.view.alerts;
  const mine = (a: LiveAlert) => a.severity !== "planned" && a.affects.stationIds.some((id) => id === pair.from || id === pair.to);
  const groups = [
    { key: "mine", title: "On your trips", note: `${names[pair.from]} → ${names[pair.to]}`, list: alerts.filter(mine) },
    { key: "line", title: "Across the line", list: alerts.filter((a) => a.severity !== "planned" && !mine(a)) },
    { key: "planned", title: "Planned", list: alerts.filter((a) => a.severity === "planned") },
  ];
  const age = ageSeconds(live, now);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`g-${g.key}`} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <h2 id={`g-${g.key}`} className="ct-text-heading">{g.title}{g.note ? <span style={{ fontWeight: 400, color: "var(--ct-ink-3)", fontSize: 14 }}> · {g.note}</span> : null}</h2>
          {g.list.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {g.list.map((a) => <li key={a.id}><AlertCard severity={a.severity} title={a.title} body={a.body} impact={a.impact} affectsYou={g.key === "mine"} when={when(a)} href={a.href} /></li>)}
            </ul>
          ) : <p style={{ color: "var(--ct-ink-3)", fontSize: 14 }}>Nothing here right now.</p>}
        </section>
      ))}
      {age !== null ? <LiveDot ageSeconds={age} stale={live.stale} /> : null}
      <Provenance source={live.source === "replay" ? "illustrative" : "live"} asOf={live.asOf ? new Date(live.asOf) : undefined} now={now ?? undefined} detail={live.cached ? "This device's last copy of 511's alerts, not current." : live.source === "replay" ? "A replayed 511 recording's alerts." : `Alerts touching ${names[pair.from]} and the whole line, from 511's service-alerts feed.`} />
    </>
  );
}
