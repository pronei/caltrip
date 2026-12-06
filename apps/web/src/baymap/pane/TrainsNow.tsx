// Caltrain's trains now, as buttons: choosing one picks it, so this is the keyboard's and the screen reader's way to
// pick a train. Grouped by direction, Southbound then Northbound, each in line order from San Francisco.
import { TrainChip, TrainMark } from "@caltrip/ui";
import type { Corridor } from "../../map/corridor";
import { chipService, SERVICE_NAME, type MapVehicle } from "../../map/model";
import { markState } from "../chips";
import type { Picked } from "../selection";
import { untilTimetable, type TimetableWait } from "../sheets";
import { howKnown, trainSaid, whereIs } from "../words";
import { capital } from "./Picked";
import p from "./pane.module.css";

type ListProps = { corridor: Corridor; trains: MapVehicle[]; picked: Picked; onPick(id: string | null): void; now: number };
/** The Area's list has no direction headings, so each row says its train's direction ("Northbound Local · …"). */
type RowWords = { direction?: boolean };

/** North to south, as the line runs. */
const inLineOrder = (corridor: Corridor, trains: MapVehicle[]) => [...trains].sort((a, b) => corridor.measureOf(a) - corridor.measureOf(b) || a.train - b.train);

/**
 * The rows: a screen reader hears one sentence (`data-said`, the same words as the train's button on the map); the eye
 * reads where the train is, then its service and how its place is known beside its mark.
 */
export function TrainList({ corridor, trains, picked, onPick, now, direction }: ListProps & RowWords) {
  const pickedId = picked.kind === "train" ? picked.train.train : null;
  return (
    <ul className={p.trains}>
      {inLineOrder(corridor, trains).map((t) => {
        const on = t.train === pickedId;
        return (
          <li key={t.train}>
            <button type="button" className={p.train} aria-pressed={on} data-train-row={t.train} onClick={() => onPick(on ? null : String(t.train))}>
              <span className={p.trainChip} aria-hidden="true"><TrainChip number={t.train} service={chipService(t.service)} size="sm" /></span>
              <span className="ct-sr" data-said="">{trainSaid(corridor, t, now)}</span>
              <span aria-hidden="true">
                <span className={p.where}>{capital(whereIs(corridor, t))}</span>
                <span className={p.how}>
                  <span className={p.mark}><TrainMark state={markState(t, now)} /></span>
                  {direction ? `${t.direction === "nb" ? "Northbound" : "Southbound"} ` : null}{SERVICE_NAME[t.service]} · {howKnown(t, now)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The pane's words while Caltrain is switched off; the glance says the first sentence. */
export const CALTRAIN_OFF = "Caltrain is switched off.";
/** ...and a trains list says this, the Bay's and the Area's alike. */
export const CALTRAIN_OFF_LIST = `${CALTRAIN_OFF} Switch it on under On the map to see its trains here and on the map.`;

const GROUPS = [
  { direction: "sb", word: "Southbound", towards: "towards San Jose" },
  { direction: "nb", word: "Northbound", towards: "towards San Francisco" },
] as const;

/**
 * With no trains, the list says why: Caltrain is off, the timetable is still on its way or couldn't load (`wait`), or
 * there are none on the line.
 */
export function TrainsNow({ corridor, trains, picked, onPick, now, on, wait }: ListProps & { on: boolean; wait?: TimetableWait }) {
  if (!on) return <p className={p.empty}>{CALTRAIN_OFF_LIST}</p>;
  if (!trains.length) return <p className={p.empty}>{wait ? untilTimetable("Train positions", wait === "failed") : "No Caltrain trains are on the line right now."}</p>;
  return (
    <>
      {GROUPS.map((g) => {
        const these = trains.filter((t) => t.direction === g.direction);
        return these.length ? (
          <div key={g.direction} className={p.group}>
            <h4 className={p.groupHead}><span>{g.word}</span> <span className={p.towards}>{g.towards}</span></h4>
            <TrainList corridor={corridor} trains={these} picked={picked} onPick={onPick} now={now} />
          </div>
        ) : null;
      })}
    </>
  );
}
