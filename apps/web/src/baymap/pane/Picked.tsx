// The train the rider picked, at the top of the pane: what and where it is, how its place is known, its next stop
// (the kit's TimeDisplay and DelayTag, with where the time came from), then the ways on and out.
import type { TripView } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { Button, DelayTag, Icon, KIND_ICON, Provenance, TimeDisplay, TrainChip, TrainMark, type ProvenanceSource } from "@caltrip/ui";
import type { CSSProperties, ReactNode } from "react";
import type { Corridor } from "../../map/corridor";
import { cx } from "../../map/format";
import { chipService, SERVICE_NAME, type MapVehicle } from "../../map/model";
import { delays } from "../../map/timetable";
import type { Timetable } from "../timetable";
import { markState, netMarkState } from "../chips";
import { swatchColor } from "../network";
import type { Picked } from "../selection";
import { HHMM, howKnown, otherTrainParts, systemOfPick, vehicleWords, whereIs } from "../words";
import { PICKED_LABEL } from "./labels";
import p from "./pane.module.css";

/** A picked train's next stop: its expected time (or the timetable's), its delay, and where that came from. */
export type NextStop = {
  station: string;
  /** "18:02": 24-hour, on the service day. */
  at: string;
  delayMinutes?: number;
  /** Where the time came from, for the Provenance line. */
  source: ProvenanceSource;
  /** The Provenance line's sentence. */
  detail: string;
  /** For a live time: when the train's report came (the line says how long ago). */
  asOf?: string;
};

/**
 * A picked train's next stop: its expected time from its own live stream, or the timetable's (with a fixture delay).
 * A train waiting at its first stop has the stop after as its next (where it is says "at San Francisco, leaves 8:55 PM");
 * one at its last has none. In the labelled scenario there is no 511: a time without a fixture delay is the published timetable's, and says so.
 */
export function nextStopOf(v: MapVehicle, t: Timetable | null, trip: TripView | null, corridor: Corridor, scenario = false): NextStop | null {
  const train = t?.schedule.train(v.train);
  if (!train || v.runEnd?.end === "terminus") return null;
  const i = train.stops.findIndex((x) => x.stationId === v.between[0]);
  const nextId = v.runEnd ? train.stops[1]?.stationId : v.between[0] !== v.between[1] ? v.between[1] : train.stops[i + 1]?.stationId;
  const stop = nextId ? train.stops.find((x) => x.stationId === nextId) : undefined;
  if (!stop || !nextId) return null;
  const name = corridor.station(nextId)?.name ?? nextId;
  const live = trip?.stops.find((x) => x.stationId === nextId);
  if (live?.expectedAt) {
    const at = HHMM.format(new Date(live.expectedAt));
    return trip?.source === "replay"
      ? { station: name, at, delayMinutes: live.delayMinutes, source: "illustrative", detail: "Expected time from a replayed 511 recording, on its clock." }
      : { station: name, at, delayMinutes: live.delayMinutes, source: "live", detail: "Expected time from the train’s own report.", asOf: trip?.asOf ?? undefined };
  }
  const scheduled = stop.arrives ?? stop.departs;
  const late = t ? delays(t.realtime).get(v.train) : undefined;
  if (late) {
    const [h, m] = scheduled.split(":").map(Number);
    const total = h * 60 + m + late;
    return { station: name, at: `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`, delayMinutes: late, source: "illustrative", detail: "The timetable's time with the fixture's illustrative delay." };
  }
  const detail = scenario ? "The published timetable's time for this stop."
    // A train the timetable places may have had a report the map set aside for its age (#234): not "yet".
    : v.provenance === "schedule" ? "No current report from this train."
    : "511 has no expected time for this train yet.";
  return { station: name, at: scheduled, source: "schedule", detail };
}

export type PickedCardProps = {
  picked: Picked;
  corridor: Corridor;
  now: number;
  onClose(): void;
  next?: NextStop | null;
  /** Reduced motion: nothing pulses, so the heading says "Following". */
  reduced?: boolean;
  /** Any system's station name by its network id, for another system's train. */
  stationName?: (id: string) => string | undefined;
  /** Which feed a system's trains come from ("511", "bart"). */
  feedOf?: (system: SystemId) => string;
  /** Any line's name and colour by its network id, for another system's train. */
  lineOf?: (id: string) => { name: string; color: string } | undefined;
};

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The system's vehicle glyph on a tile of its colour (Caltrain's is ink), beside a name that says it in words. */
export function KindTile({ system }: { system: SystemId }) {
  const style = { "--sys": system === "caltrain" ? "var(--ct-ink)" : `var(--ct-system-${system})` } as CSSProperties;
  return <span className={p.tile} style={style} aria-hidden="true"><Icon name={KIND_ICON[system]} size={17} /></span>;
}

/**
 * A pick's close mark (the owner's review, 2026-12-15): a cross in a 44px target in the card's top corner, named for a
 * screen reader ("Stop following train 133", "Close Millbrae's card"). The Lines station card takes it from the kit.
 */
export function CloseMark({ name, onClose }: { name: string; onClose(): void }) {
  return <button type="button" className={p.close} aria-label={name} onClick={onClose} data-close=""><Icon name="close" size={20} /></button>;
}

/** "Stop following", with the train it means: the close mark's name. */
const stop = (whom: string, onClose: () => void) => <CloseMark name={`Stop following ${whom}`} onClose={onClose} />;

export function PickedCard({ picked, corridor, now, onClose, next, reduced, stationName, feedOf, lineOf, timeliness }: PickedCardProps & {
  /** WP24 puts the timeliness block here, between the provenance line and the actions. */
  timeliness?: ReactNode;
}) {
  if (picked.kind === "none") return null;
  const following = reduced ? "Following " : "";
  if (picked.kind === "other") {
    // Boards 27, 28 and 31: its kind and line, where it is, how its place is known, its next stop; no timeliness.
    const v = picked.vehicle;
    const said = otherTrainParts(v, stationName ?? (() => undefined), lineOf, feedOf?.(v.system) ?? "511", now);
    const line = lineOf?.(v.line);
    const words = vehicleWords(v.system);
    return (
      <section className={p.picked} aria-label={PICKED_LABEL} tabIndex={-1}>
        <div className={p.pickedHead}>
          <KindTile system={v.system} />
          {line?.name ? <span className={p.swatch} style={{ background: swatchColor(v.system, line.color) }} aria-hidden="true" data-line-swatch="" /> : null}
          <h3 className={cx(p.pickedTitle, "ct-text-heading")}>{reduced && said.title === words.title ? `Following ${words.a}` : `${following}${said.title}`}</h3>
        </div>
        {stop(words.this, onClose)}
        {said.where ? <p className={p.pickedWhere}>{capital(said.where)}</p> : null}
        <p className={p.pickedHow}>
          <span className={p.mark} aria-hidden="true"><TrainMark state={netMarkState(v, now)} system={v.system} /></span>
          {capital(said.how)}
        </p>
        {said.next ? (
          <div className={p.next}>
            <span className="ct-text-label">Next stop</span>
            <span className={p.nextStop}>{said.next.station}</span>
            {said.next.at ? <span className={p.nextTime}>{said.next.estimate ? <span className={p.about}>about</span> : null}<TimeDisplay time={said.next.at} /></span> : null}
          </div>
        ) : null}
      </section>
    );
  }
  const id = picked.kind === "train" ? String(picked.train.train) : picked.id;
  // Another system's pick in the words of the system its id names (a boat's for a ferry); a train's if it names none.
  const words = id.includes(":") ? vehicleWords(systemOfPick(id) ?? "caltrain") : null;
  const whom = words ? words.this : `train ${id}`;
  if (picked.kind === "missing") {
    return (
      <section className={p.picked} aria-label={PICKED_LABEL} tabIndex={-1}>
        <p className={p.pickedGone}>{words ? `${words.that} isn’t on the map right now.` : `Train ${id} isn’t on the line right now.`}</p>
        {stop(whom, onClose)}
      </section>
    );
  }
  const t = picked.train;
  const late = next?.delayMinutes;
  return (
    <section className={p.picked} aria-label={PICKED_LABEL} tabIndex={-1}>
      <div className={p.pickedHead}>
        <KindTile system="caltrain" />
        <TrainChip number={t.train} service={chipService(t.service)} />
        <h3 className={cx(p.pickedTitle, "ct-text-heading")}>
          {following}{t.direction === "nb" ? "Northbound" : "Southbound"} {SERVICE_NAME[t.service]}
        </h3>
      </div>
      {stop(whom, onClose)}
      <p className={p.pickedWhere}>{capital(whereIs(corridor, t))}</p>
      <p className={p.pickedHow}>
        <span className={p.mark} aria-hidden="true"><TrainMark state={markState(t, now)} /></span>
        {capital(howKnown(t, now))}
      </p>
      {next ? (
        <>
          <div className={p.next}>
            <span className="ct-text-label">Next stop</span>
            <span className={p.nextStop}>{next.station}</span>
            <span className={p.nextTime}>
              <TimeDisplay time={next.at} />
              {late !== undefined && late < 0 ? <span className={p.early}>{-late} min early</span> : <DelayTag minutes={late} />}
            </span>
          </div>
          <Provenance className={p.prov} source={next.source} asOf={next.source === "live" && next.asOf ? new Date(next.asOf) : undefined} now={new Date(now)} detail={next.detail} />
        </>
      ) : null}
      {timeliness}
      <div className={p.actions}>
        <Button variant="secondary" href={`/ride/${t.train}`} icon={<Icon name="arrow-right" size={20} />} iconPosition="end">Ride the {t.train}</Button>
      </div>
    </section>
  );
}
