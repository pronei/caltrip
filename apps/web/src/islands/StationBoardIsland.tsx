import { useEffect, useMemo, useState } from "react";
import { DepartureRow, EmptyState, Icon, Provenance, SegmentedControl, type DepartureRowProps } from "@caltrip/ui";
import type { StationView } from "@caltrip/data/live/browser";
import type { BoardRow } from "../lib/board";
import { alertsFrom, stationNotices, whereLabel } from "../lib/alerts";
import { useLive, useNow } from "../lib/live";
import { LIVE_URL, SCENARIO } from "../lib/mode";
import { PageSources } from "./PageSources";
import { Row } from "./Row";
import s from "./StationBoardIsland.module.css";

type Panel = { id: "nb" | "sb"; label: string; rows: DepartureRowProps[]; empty: { title: string; body: string; train?: number }; };
type Props = {
  stationId: string;
  /** Scenario: both directions at the fixture moment, rendered into the HTML. Otherwise their labels and empty states, filled after hydration. */
  panels: Panel[];
  initial: "nb" | "sb";
  /** Station names by id, for where each train goes. */
  names: Record<string, string>;
};
type Loaded = { board: typeof import("../lib/board"); days: typeof import("../lib/service-days"); src: Awaited<ReturnType<typeof import("../lib/trips").loadOrigin>>["src"] };

/** How long the board waits for the live service before showing without it: its notices then arrive with the rows. */
const LIVE_WAIT_MS = 1500;

// The direction control and, at the end of its row, the live label: 44px tall already, so nothing shifts.
const HEAD = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--ct-space-3)", minHeight: "var(--ct-target)" } as const;
const NOTICES = { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "var(--ct-space-2)" } as const;
const NOTICE = {
  display: "flex", gap: "var(--ct-space-2)", alignItems: "flex-start", minHeight: "var(--ct-target)", boxSizing: "border-box", padding: "var(--ct-space-3)",
  borderRadius: "var(--ct-radius-card)", background: "var(--ct-surface)", boxShadow: "var(--ct-shadow-card)", fontSize: 14, lineHeight: "20px", color: "var(--ct-ink)", textDecoration: "none",
} as const;

const svc = (x: string) => (x === "express" || x === "limited" ? x : "local") as "express" | "limited" | "local";

/**
 * Departures for one station, one direction at a time: the last 10 minutes and the next 90. With the scenario on,
 * the page renders them at the fixture moment. Otherwise the HTML has no moment (the page's <noscript> lists the
 * day); after hydration the board comes from the station's schedule file at the service's clock (`useNow`), with the live
 * service's delays and boarding laid over it, and says how fresh they are.
 */
export default function StationBoardIsland({ stationId, panels, initial, names }: Props) {
  const [dir, setDir] = useState(initial);
  const [loaded, setLoaded] = useState<Loaded | "offline" | null>(null);
  const live = useLive<StationView>(SCENARIO ? null : stationId);
  const now = useNow(live);
  // The board holds its first-screen placeholder until the live service has answered (or not, within LIVE_WAIT_MS),
  // so a notice above the rows lands with them instead of pushing them down (#95).
  const [waited, setWaited] = useState(SCENARIO || !LIVE_URL);
  useEffect(() => {
    if (waited) return;
    const id = setTimeout(() => setWaited(true), LIVE_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  const settled = waited || (live !== null && live.status !== "connecting");

  useEffect(() => {
    if (SCENARIO) return;
    try { localStorage.setItem("caltrip.lastStation", stationId); } catch { /* not kept */ }
    Promise.all([import("../lib/board"), import("../lib/trips"), import("../lib/service-days")])
      .then(([board, t, days]) => t.loadOrigin(stationId).then((o) => ({ board, days, src: o.src })))
      // After both steps, so a schedule file that can't load is caught as well as the code.
      .then(setLoaded, () => setLoaded("offline"));
  }, [stationId]);

  const minute = now ? Math.floor(now.getTime() / 60_000) : 0;
  const rows: BoardRow[] | null = useMemo(() => {
    if (SCENARIO || !loaded || loaded === "offline" || !now || !settled) return null;
    return loaded.board.liveBoard(loaded.board.boardAt(loaded.src, stationId, now, 10, 90, loaded.board.LATE_SLACK), live?.view ?? null, now);
  }, [loaded, minute, live?.view, settled]);

  // An empty window says when the next train leaves, and that none runs today when that is why (a weekday-only station on
  // a Saturday): from the station's own timetable, with the train's page to open.
  const emptyFor = (p: Panel): Panel["empty"] => {
    if (!loaded || loaded === "offline" || !now) return p.empty;
    const { serviceDay, nextWords, quietWords } = loaded.days, tz = loaded.src.timezone;
    const day = serviceDay(loaded.src, stationId, (t) => t.direction === p.id, now);
    if (!day.ever) return p.empty; // the end of the line, or no service at all: the page's own words
    const way = p.label.toLowerCase(), to = day.next && (names[day.next.terminus] ?? day.next.terminus);
    return {
      title: day.quiet ? `No ${way} trains ${quietWords(day.quiet)}` : day.today ? p.empty.title : `No more ${way} trains today`,
      body: to ? `${nextWords(day, now, tz).slice(0, -1)}, to ${to}.` : nextWords(day, now, tz),
      train: day.next?.train,
    };
  };
  const shown: Panel[] = SCENARIO || !rows ? panels : panels.map((p) => ({
    ...p,
    empty: rows.some((r) => r.direction === p.id) ? p.empty : emptyFor(p),
    rows: rows.filter((r) => r.direction === p.id).map((r) => ({
      train: r.train, service: svc(r.service), departs: r.departs, destination: names[r.destination] ?? r.destination,
      delayMinutes: r.delayMinutes, boarding: r.status === "boarding", departed: r.status === "departed",
      minutesUntil: Math.round(((r.expectedAt ?? r.departsAt) - now!.getTime()) / 60_000), href: `/ride/${r.train}`,
    })),
  }));
  const anyLive = rows?.some((r) => r.provenance !== "schedule") ?? false;
  // 511's notices about the station itself (not a train, not planned), from the stream the board already follows.
  const notices = rows && live?.view ? stationNotices(live.view.alerts, stationId) : [];
  // The alerts' own age, not the board's: their copy can be hours older than the trip updates (#158).
  const from = live ? alertsFrom(live, now) : "From 511";

  return (
    <div className={`${s.root} ct-first-screen`}>
      <div style={HEAD}>
      <SegmentedControl
        className={`${s.control} ct-js-only`}
        label="Direction"
        // The panels exist once the board has loaded; until then there is nothing for a tab to control.
        items={shown.map((p) => ({ id: p.id, label: p.label, controls: SCENARIO || rows ? `board-${p.id}` : undefined }))}
        value={dir}
        onChange={(id) => setDir(id as "nb" | "sb")}
      />
      {loaded === "offline" ? null : <PageSources of="board" live={live} used={anyLive} align="end" tight />}
      </div>
      {notices.length ? (
        // Inline styles, not the module: one more rule there takes the station page's CSS past Astro's 4 KB inline
        // limit (scripts/motion-css.mjs), and taps into the page would lose their transition.
        <ul aria-label="Notices" style={NOTICES}>
          {notices.map((a) => (
            <li key={a.id} className="ct-arrive">
              <a href="/alerts" style={NOTICE}>
                <span style={{ flex: "none", display: "inline-flex", color: "var(--ct-late)" }}><Icon name="alert" size={20} /></span>
                <span><strong>{a.title}</strong> <span style={{ display: "block", color: "var(--ct-ink-2)", textDecoration: "underline" }}>{whereLabel(a, (id) => names[id] ?? id)} · {from} · All alerts</span></span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {!SCENARIO && !rows ? (
        <p className={`${s.status} ct-js-only`} role="status">{loaded === "offline" ? "Can't load this station's timetable: you seem to be offline." : "Loading departures…"}</p>
      ) : (
        shown.map((p) => (
          <div key={p.id} id={`board-${p.id}`} role="tabpanel" aria-label={p.label} className={`${s.panel} ct-nojs-show`} hidden={p.id !== dir} tabIndex={0}>
            <h3 className={`ct-text-label ct-nojs-heading ${s.nojsHeading}`}>{p.label}</h3>
            {p.rows.length ? (
              <ul className={s.rows}>{p.rows.map((r) => <Row key={`${r.train}-${r.departs}`} carryKey={`row-${p.id}-${r.train}-${r.departs}`}><DepartureRow {...r} direction={p.id} /></Row>)}</ul>
            ) : (
              <EmptyState title={p.empty.title} body={p.empty.body} headingLevel={3} action={p.empty.train ? (
                // Inline for the reason the notices' styles are.
                <a href={`/ride/${p.empty.train}`} style={{ display: "inline-flex", alignItems: "center", minHeight: "var(--ct-target)", fontWeight: 700 }}>Train {p.empty.train} and its stops</a>
              ) : undefined} />
            )}
          </div>
        ))
      )}
      {rows ? (
        <div className={s.foot}>
          <Provenance
            source={anyLive ? (live!.source === "replay" ? "illustrative" : undefined) : "schedule"}
            detail={anyLive
              ? live!.cached ? "Times are the published timetable; delays and boarding are this device's last copy from 511, not current."
                : live!.source === "replay" ? "Times are the published timetable; delays and boarding are a replayed 511 recording, on its clock."
                : "Times are the published timetable; delays and boarding are from 511."
              : rows.length ? "No live data for these trains right now." : undefined}
          />
        </div>
      ) : null}
    </div>
  );
}
