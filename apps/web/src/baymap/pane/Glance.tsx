// The sheet at peek: two lines, inside the one button that opens it (the kit Sheet's `glance`), so everything here is
// phrasing content (spans, the kit's chips and times; no links, headings or blocks). A train picked: its next stop,
// time and delay. Nothing picked on the Bay: the count and the time. Snapped: the station and its next Caltrain.
// The button's name starts with the pane's title, so it matches the region it opens.
import type { SystemId } from "@caltrip/data/network";
import { DelayTag, TimeDisplay, TrainChip } from "@caltrip/ui";
import type { Corridor } from "../../map/corridor";
import { formatClock } from "../../map/format";
import { chipService, SERVICE_NAME, type MapDeparture, type MapStation } from "../../map/model";
import type { Picked } from "../selection";
import { howKnown, otherTrainParts, systemOfPick, vehicleWords, whereIs } from "../words";
import { capital, KindTile, type NextStop } from "./Picked";
import { TIMETABLE_FAILED } from "../sheets";
import { CALTRAIN_OFF } from "./TrainsNow";
import { BAY_TITLE } from "./labels";
import p from "./pane.module.css";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
const dot = <> <span aria-hidden="true">·</span> </>;

export function Glance({ picked, corridor, now, trains, caltrainOn = true, clock, station, next, stationName, departure, feedOf, lineOf, surface = "sheet", failed = false }: {
  picked: Picked;
  corridor: Corridor;
  now: number;
  /** How many Caltrain trains the pane lists. */
  trains: number;
  /** Caltrain's switch: off, the glance says so in the pane's words instead of a count. */
  caltrainOn?: boolean;
  clock: number | null;
  /** The snapped station: the glance is its name and its next Caltrain. */
  station?: MapStation;
  next?: NextStop | null;
  stationName?: (id: string) => string | undefined;
  /** The snapped station's next Caltrain departure; `null` when the board has none; left out while the board hasn't loaded. */
  departure?: MapDeparture | null;
  /** Which feed a system's trains come from ("511", "bart"), for another system's picked train. */
  feedOf?: (system: SystemId) => string;
  /** Any line's name by its network id, for another system's picked train. */
  lineOf?: (id: string) => { name: string } | undefined;
  /** What the pane is called where this glance opens it: the phone's sheet, or the desktop's panel (the floating glance). */
  surface?: "sheet" | "panel";
  /** The timetable couldn't load: the glance says that, by name, rather than that it is loading. */
  failed?: boolean;
}) {
  const title = station ? station.name : BAY_TITLE;
  const named = <span className="ct-sr">{title}. </span>;
  if (picked.kind === "train") {
    const t = picked.train;
    const what = `${t.direction === "nb" ? "Northbound" : "Southbound"} ${SERVICE_NAME[t.service]}`;
    const late = next?.delayMinutes;
    return (
      <>
        {named}
        <span className={p.g1}>
          <KindTile system="caltrain" />
          <TrainChip number={t.train} service={chipService(t.service)} size="sm" />{" "}
          <span>{next ? `Next stop ${next.station}` : what}</span>{" "}
          {next ? <span className={p.push}><TimeDisplay time={next.at} /></span> : null}
        </span>{" "}
        <span className={p.g2}>
          {next ? (
            <>
              {late === undefined ? null : late < 0 ? <>{-late} min early{dot}</> : <><DelayTag minutes={late} compact />{dot}</>}
              {what}{dot}{howKnown(t, now)}
            </>
          ) : (
            <>{capital(whereIs(corridor, t))}{dot}{howKnown(t, now)}</>
          )}
        </span>
      </>
    );
  }
  if (picked.kind === "other") {
    // The card's own words (../words.ts › otherTrainParts): its title, then where it is and how that is known.
    const v = picked.vehicle;
    const said = otherTrainParts(v, stationName ?? (() => undefined), lineOf, feedOf?.(v.system) ?? "511", now);
    return (
      <>
        {named}
        <span className={p.g1}><KindTile system={v.system} /> <span>{said.title}</span></span>{" "}
        <span className={p.g2}>{said.where ? <>{capital(said.where)}{dot}{said.how}</> : capital(said.how)}</span>
      </>
    );
  }
  if (picked.kind === "missing") {
    // Another system's pick in the words of the system its id names (a boat's for a ferry); a train's if it names none.
    const other = picked.id.includes(":") ? vehicleWords(systemOfPick(picked.id) ?? "caltrain") : null;
    return (
      <>
        {named}
        <span className={p.g1}>{other ? `${other.that} isn’t on the map right now` : `Train ${picked.id} isn’t on the line right now`}</span>{" "}
        {/* Its card's close mark lets it go (the owner's review, 2026-12-15): this says where that is. */}
        <span className={p.g2}>{`Close its card in the ${surface} to stop following it`}</span>
      </>
    );
  }
  const loading = failed ? TIMETABLE_FAILED : (
    <>
      <span className="ct-js-only">Loading the timetable…</span>
      <span className="ct-nojs-only">Train positions need script</span>
    </>
  );
  if (station) {
    return (
      <>
        <span className={p.g1}>{station.name}</span>{" "}
        <span className={p.g2}>
          {departure ? (
            <>
              Next Caltrain <TrainChip number={departure.train} service={chipService(departure.service)} size="sm" />{" "}
              <span className={p.mono}>{formatClock(departure.departs)}</span> to {departure.destination}
            </>
          ) : departure === undefined ? loading : "No more Caltrain departures in the next hour"}
        </span>
      </>
    );
  }
  return (
    <>
      <span className={p.g1}>{title}</span>{" "}
      <span className={p.g2}>
        {!caltrainOn ? CALTRAIN_OFF : clock === null ? loading : (
          <>
            {trains} Caltrain {trains === 1 ? "train" : "trains"}{dot}{DAY.format(clock)} <span className={p.mono}>{CLOCK.format(clock)}</span>
          </>
        )}
      </span>
    </>
  );
}
