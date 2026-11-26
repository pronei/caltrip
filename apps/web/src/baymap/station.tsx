// The Station view, whole: the schematic (kit PlatformPlan, no basemap) and its sheet, with its own live
// subscription, clock and board, so the island only mounts it. M5 rebuilds what is inside without touching the island.
import type { StationView as LiveStationView } from "@caltrip/data/live/browser";
import { DepartureRow, PlatformPlan, Provenance, Sheet, type PlatformPlanProps, type SheetProps } from "@caltrip/ui";
import { useMemo, useState } from "react";
import type { Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { chipService, type MapDeparture, type MapFirstPaint, type MapStation, type MapVehicle } from "../map/model";
import { BY_DIRECTION, PLANS } from "../map/plans";
import { boardAt, formatWhen, minutesUntil } from "../map/timetable";
import { stationNotices } from "../lib/alerts";
import { useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import { shortcutPath } from "./camera";
import { untilTimetable } from "./sheets";
import { useTimetable } from "./timetable";
import s from "./BayMap.module.css";

export type StationPlan = PlatformPlanProps & { illustrative: boolean };

/** The platform plan for a station at a moment: trains standing at it, arriving, or just gone, on their tracks. */
export function stationPlan(corridor: Corridor, stationId: string, vehicles: MapVehicle[], board: MapDeparture[] | null): StationPlan {
  const name = corridor.station(stationId)?.name ?? stationId;
  // Diridon's surveyed-looking plan is the scenario's (illustrative); without it every station is schematic.
  const plan = SCENARIO ? PLANS[stationId] : undefined;
  const { arrivals, ...layout } = plan ?? BY_DIRECTION;
  const trains = vehicles.flatMap((p) => {
    const at = p.between[0] === p.between[1];
    const status = at && p.between[0] === stationId ? (p.boarding ? "boarding" : "arriving")
      : !at && p.between[1] === stationId && p.fraction >= 0.6 ? "arriving"
      : !at && p.between[0] === stationId && p.fraction <= 0.2 ? "departed"
      : null;
    if (!status) return [];
    // A plan's tracks come from the real-time layer (or the plan's illustrative arrivals); elsewhere, the direction's.
    const track = plan ? Number(board?.find((d) => d.train === p.train)?.track ?? arrivals?.[p.train]) : p.direction === "nb" ? 1 : 2;
    if (!track) return [];
    return [{ number: p.train, service: chipService(p.service), track, status, direction: p.direction } as const];
  });
  return { station: name, ...layout, trains, illustrative: Boolean(plan) };
}

function StationSheet({ stationId, board, notices, from, clock }: { stationId: string; board: MapDeparture[] | null; notices: string[]; from: string; clock: number }) {
  const rows = board ?? [];
  const boarding = rows.filter((r) => r.status === "boarding");
  const next = rows.filter((r) => r.status !== "boarding").slice(0, 6);
  const illustrative = rows.some((r) => r.provenance === "illustrative");
  const row = (d: MapDeparture) => (
    <li key={d.train}>
      <DepartureRow
        train={d.train}
        service={chipService(d.service)}
        departs={d.departs}
        delayMinutes={d.delayMinutes}
        track={d.track}
        trackChangedFrom={d.trackChangedFrom}
        boarding={d.status === "boarding"}
        departed={d.status === "departed"}
        destination={d.destination}
        minutesUntil={minutesUntil(d, new Date(clock))}
      />
    </li>
  );
  return (
    <>
      <section className={s.section} aria-labelledby="station-boarding">
        <h3 id="station-boarding" className={cx(s.sectionTitle, "ct-text-label")}>Boarding now</h3>
        {boarding.length ? <ul className={s.rows}>{boarding.map(row)}</ul> : <p className={s.empty}>{board ? "No train at the platforms right now." : untilTimetable("The platforms")}</p>}
      </section>
      <section className={s.section} aria-labelledby="station-next">
        <h3 id="station-next" className={cx(s.sectionTitle, "ct-text-label")}>Next departures</h3>
        {next.length ? <ul className={s.rows}>{next.map(row)}</ul> : board ? <p className={s.empty}>No more departures in the next hour.</p> : null}
        <Provenance
          source={illustrative || (SCENARIO && notices.length) ? "illustrative" : "schedule"}
          detail={SCENARIO && (illustrative || notices.length) ? "Times are the published timetable; tracks, delays, boarding and notices are fixture values."
            : `Times are the published timetable; ${[illustrative ? "delays and boarding are illustrative" : "", notices.length ? `notices are from ${from}` : "", illustrative ? "" : "the station page has live delays where 511 gives them"].filter(Boolean).join("; ")}.`}
        />
      </section>
      {/* Under the board, not over it: 511's notices arrive after the timetable, and here they move only the links below. */}
      {notices.map((n) => <p key={n} className={s.notice}>{n}{SCENARIO ? null : <> <a href="/alerts">From {from}</a></>}</p>)}
      <div className={s.section}>
        <div className={s.actions}>
          <a className={s.actionLink} href={shortcutPath("area", stationId)}>Map of the area</a>
          <a className={s.actionLink} href={`/stations/${stationId}`}>Station page</a>
        </div>
      </div>
    </>
  );
}

export function StationView(p: {
  station: MapStation;
  corridor: Corridor;
  first: MapFirstPaint;
  /** The scenario's notices for this station (illustrative); outside it, 511's from the station's own stream. */
  notices: string[];
  timetableUrl: string;
  /** Caltrain's trains as the map has them, for the plan. */
  trains: MapVehicle[];
  sheet: Pick<SheetProps, "height" | "onHeightChange" | "className">;
  planClassName?: string;
  foot?: string;
}) {
  const { station, corridor, first } = p;
  const live = useLive<LiveStationView>(SCENARIO ? null : station.id);
  const wall = useNow(live);
  const [opened] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  const timetable = useTimetable(p.timetableUrl);
  // The scenario's clock runs from its 5:57 PM, from when the page opened; otherwise the rider's (or a replay's).
  const clock = wall === null ? (first.now ? Date.parse(first.now) : null) : SCENARIO && first.now ? Date.parse(first.now) + (performance.now() - opened) : wall.getTime();
  const minute = clock === null ? null : Math.floor(clock / 60_000);
  const board = useMemo(
    () => (timetable && minute !== null ? boardAt(timetable.schedule, timetable.realtime, station.id, new Date(minute * 60_000)) : (first.board ?? null)),
    [timetable, minute, station.id, first.board],
  );
  const notices = SCENARIO ? p.notices : live?.view ? stationNotices(live.view.alerts, station.id).map((a) => a.title) : [];
  const from = live?.cached ? "this device's last copy from 511, not current" : live?.source === "replay" ? "a replayed 511 recording" : "511";
  const { illustrative, ...plan } = stationPlan(corridor, station.id, p.trains, board);
  return (
    <>
      <div className={cx(s.plan, p.planClassName)}>
        <PlatformPlan {...plan} className={s.planSvg} />
        <div className={s.planCaption}>
          <Provenance source={illustrative ? "illustrative" : "schedule"} detail={illustrative ? "The track layout, closures and tracks are fixture values, drawn schematically." : "Schematic: one track and platform per direction, as the timetable lists them."} />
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
        <StationSheet stationId={station.id} board={board} notices={notices} from={from} clock={clock ?? Date.now()} />
        {p.foot ? <p className={cx(s.sheetFoot, "ct-text-small")}>{p.foot}</p> : null}
      </Sheet>
    </>
  );
}
