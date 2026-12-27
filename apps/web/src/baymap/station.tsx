// The Station view, whole: the schematic (kit PlatformPlan, no basemap) and its sheet, with its own live
// subscriptions, clock and board, so the island only mounts it. A train is drawn only while it is arriving, at the
// platform or departing by 511's times or position (./platform.ts); the timetable alone outlines the next train.
// This is the Station mode: /map/<station>/platforms ships it in its first script (BayMapStation); the other map pages
// load it after hydration (./modes.ts). What only the Station view shows belongs here or in a part only this file
// imports (./platform.ts, ../map/plans); never import it from the core (islands/BayMap.tsx) or another mode.
import type { LiveDeparture, NetworkView, StationView as LiveStationView } from "@caltrip/data/live/browser";
import { DepartureRow, PlatformPlan, Provenance, Sheet, type PlatformPlanProps, type PlatformPlanTrain, type SheetProps } from "@caltrip/ui";
import { useMemo, useState } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, type MapDeparture, type MapFirstPaint, type MapStation, type MapVehicle } from "../map/model";
import { BY_DIRECTION, PLANS } from "../map/plans";
import { boardAt, formatWhen, minutesUntil } from "../map/timetable";
import { alertsFrom, stationNotices } from "../lib/alerts";
import { heardFrom, useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import { shortcutPath } from "./camera";
import type { StationMode } from "./modes";
import { untilTimetable } from "./sheets";
import { bannerText, minutesAway, nextTrains, platformTrains, rowStatus, type PlatformTrain } from "./platform";
import { useTimetable } from "./timetable";
import s from "./BayMap.module.css";

export type StationPlan = Omit<PlatformPlanProps, "trains" | "banners"> & { illustrative: boolean };

/** The platform plan's layout for a station: Diridon's illustrative plan in the scenario, else a track per direction. */
export function stationPlan(corridor: Corridor, stationId: string): StationPlan {
  const name = corridor.station(stationId)?.name ?? stationId;
  // Diridon's surveyed-looking plan is the scenario's (illustrative); without it every station is schematic.
  const plan = SCENARIO ? PLANS[stationId] : undefined;
  const { arrivals: _arrivals, ...layout } = plan ?? BY_DIRECTION;
  return { station: name, ...layout, ends: { south: "San Jose", north: "San Francisco" }, illustrative: Boolean(plan) };
}

/** The track a train is drawn on: the board's (or the plan's illustrative) track on a plan with numbered tracks, else its direction's. */
function trackFor(stationId: string, train: string, direction: "nb" | "sb", board: MapDeparture[] | null): number | null {
  const plan = SCENARIO ? PLANS[stationId] : undefined;
  if (!plan) return BY_DIRECTION_TRACK[direction];
  const t = Number(board?.find((d) => String(d.train) === train)?.track ?? plan.arrivals?.[Number(train)]);
  return t || null;
}
const BY_DIRECTION_TRACK = { nb: 1, sb: 2 } as const;

/** What a banner calls a track: its platform's label ("southbound platform") where the plan has one, else "track 2". */
function platformName(layout: StationPlan, track: number): string {
  const label = layout.platforms.find((p) => p.after === track)?.label ?? layout.platforms.find((p) => p.after === track - 1)?.label;
  return label ? label.toLowerCase() : layout.trackLabels?.[track] ? `${layout.trackLabels[track].toLowerCase()} track` : `track ${track}`;
}

/** The timetable's departures as the plan's next-train candidates: scheduled, never drawn as a train. */
function scheduledDepartures(board: MapDeparture[] | null, clock: number): LiveDeparture[] {
  return (board ?? []).map((d) => ({ ...d, destination: d.destination, scheduledAt: new Date(clock + minutesUntil({ ...d, delayMinutes: undefined }, new Date(clock)) * 60_000).toISOString(), expectedAt: undefined, provenance: "schedule" as const }));
}

/** A drawn train's row: the board's row for it where there is one, else one made from 511's departure. */
function rowFor(t: PlatformTrain, board: MapDeparture[] | null, departures: LiveDeparture[], corridor: Corridor): MapDeparture | null {
  const fromBoard = board?.find((d) => String(d.train) === t.train);
  if (fromBoard) return fromBoard;
  const d = departures.find((x) => String(x.train) === t.train);
  if (!d) return null;
  return { ...d, destination: d.destination ? (corridor.station(d.destination)?.name ?? d.destination) : "" };
}

function StationSheet({ stationId, board, live, here, notices, from, clock, stale, noLive, unheard = false, failed = false }: {
  stationId: string;
  board: MapDeparture[] | null;
  /** 511's departures by train number, those it has a time for: their minutes and delay, as the plan reads them. */
  live: ReadonlyMap<string, LiveDeparture>;
  /** The trains on the plan, each with its row and its state's words. */
  here: { row: MapDeparture; words: string }[];
  notices: string[];
  /** Where the notices came from and, for a copy that isn't current, how old: `lib/alerts.ts` › `alertsFrom`. */
  from: string;
  clock: number;
  stale: boolean;
  /** No view from the live service at all. */
  noLive: boolean;
  /** With no view: the station's stream is connecting or hasn't answered, so nothing is said about 511's times (#240). */
  unheard?: boolean;
  /** The timetable couldn't load: with no board, the sheet says that rather than that it is loading. */
  failed?: boolean;
}) {
  const rows = board ?? [];
  const drawn = new Set(here.map((h) => String(h.row.train)));
  const next = rows.filter((r) => !drawn.has(String(r.train)) && r.status !== "boarding").slice(0, 6);
  const illustrative = rows.some((r) => r.provenance === "illustrative");
  const liveRows = next.some((r) => live.has(String(r.train)));
  /** The plan's own figure (platform.ts › minutesAway) for a train 511 times; the timetable's for the rest. */
  const minutes = (d: MapDeparture) => {
    const timed = live.get(String(d.train));
    return timed ? minutesAway(timed, clock) : Math.max(1, minutesUntil(d, new Date(clock)));
  };
  const row = (d: MapDeparture, words?: string) => (
    <li key={d.train} data-row={d.train}>
      <DepartureRow
        train={d.train}
        service={chipService(d.service)}
        departs={d.departs}
        delayMinutes={(live.get(String(d.train)) ?? d).delayMinutes}
        track={d.track}
        trackChangedFrom={d.trackChangedFrom}
        departed={!words && d.status === "departed"}
        destination={d.destination}
        // A train on the plan says its state in words in place of the minutes.
        minutesUntil={words ? undefined : minutes(d)}
      />
      {words ? <p className={cx(s.rowState, "ct-text-small")}>{words}{SCENARIO ? null : " · live from 511"}</p> : null}
    </li>
  );
  return (
    <>
      <section className={s.section} aria-labelledby="station-here">
        <h3 id="station-here" className={cx(s.sectionTitle, "ct-text-label")}>At the platforms</h3>
        {here.length ? <ul className={s.rows}>{here.map((h) => row(h.row, h.words))}</ul>
          : <p className={s.empty}>{stale ? "Live times are out of date, so no train is shown at the platforms." : noLive && board ? (unheard ? "Live times from 511 haven’t reached the page yet, so no train is shown at the platforms." : "No live times from 511 right now, so no train is shown at the platforms.") : board ? "No train at the platforms right now." : untilTimetable("The platforms", failed)}</p>}
      </section>
      <section className={s.section} aria-labelledby="station-next">
        <h3 id="station-next" className={cx(s.sectionTitle, "ct-text-label")}>Next departures</h3>
        {next.length ? <ul className={s.rows}>{next.map((d) => row(d))}</ul> : board ? <p className={s.empty}>No more departures in the next hour.</p> : null}
        <Provenance
          source={illustrative || (SCENARIO && notices.length) ? "illustrative" : "schedule"}
          detail={SCENARIO && (illustrative || notices.length) ? "Times are the published timetable; tracks, delays, boarding and notices are fixture values."
            : `Times are the published timetable; ${[illustrative ? "delays and boarding are illustrative" : "", liveRows ? "delays and minutes are live from 511 where it has a time" : "", notices.length ? `notices are ${from.charAt(0).toLowerCase()}${from.slice(1)}` : "", illustrative ? "" : "a train is shown at the platforms only from 511's live times"].filter(Boolean).join("; ")}.`}
        />
      </section>
      {/* Under the board, not over it: 511's notices arrive after the timetable, and here they move only the links below. */}
      {notices.map((n) => <p key={n} className={s.notice}>{n}{SCENARIO ? null : <> <a href="/alerts">{from}</a></>}</p>)}
      <div className={s.section}>
        <div className={s.actions}>
          <a className={s.actionLink} href={shortcutPath("area", stationId)}>Map of the area</a>
          <a className={s.actionLink} href={`/stations/${stationId}`}>Station page</a>
        </div>
      </div>
    </>
  );
}

export type StationViewProps = {
  station: MapStation;
  corridor: Corridor;
  first: MapFirstPaint;
  /** The scenario's notices for this station (illustrative); outside it, 511's from the station's own stream. */
  notices: string[];
  timetableUrl: string;
  /** Caltrain's trains as the map has them. Only the scenario reads them (its illustrative trains standing here). */
  trains: MapVehicle[];
  sheet: Pick<SheetProps, "height" | "onHeightChange" | "className">;
  planClassName?: string;
  foot?: string;
};

export function StationView(p: StationViewProps) {
  const { station, corridor, first } = p;
  const live = useLive<LiveStationView>(SCENARIO ? null : station.id);
  // 511's position, for "stopped here" (the network view's `standing`). Without it the times alone decide.
  const net = useLive<NetworkView>(SCENARIO ? null : "network");
  // The passing states change on the second, so this view's clock ticks every second.
  const wall = useNow(live, 1000);
  const [opened] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  const { timetable, failed } = useTimetable(p.timetableUrl);
  // The scenario's clock runs from its 5:57 PM, from when the page opened; otherwise the service's (useNow: 511's
  // real time, or a replay's), so a device whose clock is wrong still sees trains pass when they do.
  const clock = wall === null ? (first.now ? Date.parse(first.now) : null) : SCENARIO && first.now ? Date.parse(first.now) + (performance.now() - opened) : wall.getTime();
  const minute = clock === null ? null : Math.floor(clock / 60_000);
  const board = useMemo(
    () => (timetable && minute !== null ? boardAt(timetable.schedule, timetable.realtime, station.id, new Date(minute * 60_000)) : (first.board ?? null)),
    [timetable, minute, station.id, first.board],
  );
  const notices = SCENARIO ? p.notices : live?.view ? stationNotices(live.view.alerts, station.id).map((a) => a.title) : [];
  // The notices' own age, not the trips': the alerts copy can be hours older than the trip updates (#158, #224). The
  // link and the Provenance line both say it, in the station page's words ("From 511 · Stale · 125 min").
  const from = live ? alertsFrom(live, wall) : "From 511";
  const { illustrative, ...layout } = stationPlan(corridor, station.id);

  const departures = live?.view?.departures ?? [];
  // A stale view can't claim a train is there; nor can a stale position. No view at all is "no live data", not stale.
  const stale = !SCENARIO && Boolean(live?.view) && live!.stale;
  const noLive = !SCENARIO && !live?.view;
  const heard = SCENARIO ? "none" : heardFrom(live);
  // Stopped here by 511's position: a live departure the service marks boarding (its reported fix at the platform,
  // the stop still predicted), or a Caltrain vehicle the network view reports standing here. An estimated place
  // (#122) is not a position and never holds a train at the platform.
  const standing = new Set([
    ...departures.filter((d) => d.status === "boarding" && d.provenance !== "schedule").map((d) => String(d.train)),
    ...(net?.view && !net.stale ? net.view.vehicles.filter((v) => v.system === "caltrain" && v.source === "reported" && v.standing === station.id).map((v) => v.id) : []),
  ]);
  // Trains whose run starts here: they never arrive, they stand and depart.
  const originating = new Set(departures.filter((d) => timetable?.schedule.train(d.train)?.stops[0]?.stationId === station.id).map((d) => String(d.train)));
  const drawn: PlatformTrain[] = clock === null ? []
    : SCENARIO
      // The scenario's illustrative trains standing here, as the fixture has them.
      ? p.trains.filter((v) => v.between[0] === station.id && v.between[1] === station.id).map((v) => ({ train: String(v.train), service: v.service, direction: v.direction, kind: "at-platform" as const, arrivesAt: clock, departsAt: clock, byPosition: true }))
      : platformTrains(departures, clock, standing, stale, originating);
  const placed = drawn.flatMap((t) => {
    const track = trackFor(station.id, t.train, t.direction, board);
    return track ? [{ t, track }] : [];
  });
  const nextStop = (t: PlatformTrain) => {
    const train = timetable?.schedule.train(Number(t.train));
    const i = train?.stops.findIndex((x) => x.stationId === station.id) ?? -1;
    const id = i >= 0 ? train?.stops[i + 1]?.stationId : undefined;
    return id ? corridor.station(id)?.name : undefined;
  };
  // Only departures 511 gives a time for, and none from a stale view: the rest of the list is the timetable's.
  const timed = new Map(stale ? [] : departures.filter((d) => d.provenance !== "schedule" && d.status !== "cancelled" && d.expectedAt).map((d) => [String(d.train), d] as const));
  const candidates = departures.length && !stale ? departures : clock === null ? [] : scheduledDepartures(board, clock);
  const next = clock === null ? [] : nextTrains(candidates, clock, drawn).flatMap((n) => {
    const track = trackFor(station.id, n.train, n.direction, board);
    return track ? [{ n, track }] : [];
  });
  const trains: PlatformPlanTrain[] = [
    ...placed.map(({ t, track }) => ({ number: t.train, service: chipService(t.service), track, direction: t.direction, status: t.kind })),
    ...next.map(({ n, track }) => ({ number: n.train, service: chipService(n.service), track, direction: n.direction, status: "next" as const, note: `in ${n.inMinutes} min${n.live ? "" : ", scheduled"}` })),
  ];
  const banners = placed.map(({ t, track }) => ({ id: t.train, state: t.kind, text: bannerText(t, { platform: platformName({ ...layout, illustrative }, track), nextStop: nextStop(t), now: clock ?? undefined }) }));
  const here = placed.flatMap(({ t }) => {
    const row = rowFor(t, board, departures, corridor);
    return row ? [{ row, words: rowStatus(t.train, drawn) ?? "" }] : [];
  });

  return (
    <>
      <div className={cx(s.plan, p.planClassName)} data-station-view="">
        <PlatformPlan {...layout} trains={trains} banners={banners} className={s.planBody} />
        <div className={s.planCaption}>
          {stale ? <p className={cx(s.planStale, "ct-text-small")}>Live times are out of date, so no train is drawn.</p> : null}
          <Provenance
            source={illustrative || SCENARIO ? "illustrative" : drawn.length ? "live" : "schedule"}
            detail={illustrative ? "The track layout, closures and tracks are fixture values, drawn schematically."
              : SCENARIO ? "Schematic: one track and platform per direction. The trains are the fixture's."
              : "Schematic: one track and platform per direction. A train is drawn only from 511's live times or position; a dashed outline is the next train."}
          />
        </div>
      </div>
      <Sheet
        open
        persistent
        title={`${station.name} platforms`}
        subtitle={clock === null ? untilTimetable("Departures here") : formatWhen(new Date(clock))}
        height={p.sheet.height}
        onHeightChange={p.sheet.onHeightChange}
        side="auto"
        position="absolute"
        className={p.sheet.className}
      >
        <StationSheet stationId={station.id} board={board} live={timed} here={here} notices={notices} from={from} clock={clock ?? Date.now()} stale={stale} noLive={noLive} unheard={heard === "waiting" || heard === "unheard"} failed={failed} />
        {p.foot ? <p className={cx(s.sheetFoot, "ct-text-small")}>{p.foot}</p> : null}
      </Sheet>
    </>
  );
}

/** The Station mode, as the island takes it (./modes.ts). */
export const station: StationMode = { StationView };
