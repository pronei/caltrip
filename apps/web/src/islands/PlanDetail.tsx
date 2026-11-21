import { AlertCard, Button, StopsDisclosure } from "@caltrip/ui";
import type { LiveAlert, TripView } from "@caltrip/data/live/browser";
import { alertTopic } from "../lib/alerts";
import { compare, type Contender } from "../lib/compare";
import { useLive } from "../lib/live";
import { whereNow } from "../lib/where";
import type { Pair, PlanOption } from "../lib/trips";
import s from "./PlanIsland.module.css";

export type PlanDetailProps = {
  o: PlanOption;
  /** This row's place among `contenders`, which are every row as the comparison sees it. */
  i: number;
  contenders: Contender[];
  pair: Pair;
  name: (id: string) => string;
  /** The alerts from 511 that name this train or either station. */
  alerts: LiveAlert[];
  timeZone: string;
  /** A ride page exists for the train and it is running. */
  ride: boolean;
  /** This row is the open one: only then does it follow the train's own trip (one stream, `<details name>` keeps one open). */
  open: boolean;
};

const alertWhen = (a: LiveAlert, timeZone: string) => {
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
  return a.severity === "planned" ? `Starts ${date(a.startsAt)}` : a.endsAt ? `Through ${date(a.endsAt)}` : undefined;
};

/**
 * What a row opens to: what is true of that train. How it compares with the others, where it runs, its stops with
 * times, alerts from 511 that name it. Loaded after the options appear (with the scenario on, it is in the page), so
 * the page's first script doesn't carry what only an open row needs.
 */
export default function PlanDetail({ o, i, contenders, pair, name, alerts, timeZone, ride, open }: PlanDetailProps) {
  const note = compare(contenders, i);
  // Where the train is now, while the row is open: a stream for this one train, closed with the row. A stale view says nothing.
  const trip = useLive<TripView>(open ? o.train : null);
  const where = trip && !trip.stale ? whereNow(trip.view, o, pair, name, timeZone) : null;
  // No entrance fade: the detail is mostly figures (stop times, minutes, the train number), and figures swap at once.
  return (
    <div className={s.detail}>
      {where ? <p className={s.where}>{where}</p> : null}
      {note ? <p className={s.compare}>{note}</p> : null}
      <p className={s.runs}>From {name(o.origin)} · to {name(o.terminus)}</p>
      <StopsDisclosure
        listOnly
        stops={o.stops.map((x) => ({ name: name(x.id), time: x.time, isYours: x.id === pair.to }))}
        skipped={o.service !== "local" && o.skipped > 0 ? o.skipped : undefined}
      />
      {alerts.length ? (
        <ul className={s.alerts}>
          {alerts.map((al) => <li key={al.id}><AlertCard className={s.alert} severity={al.severity} label={alertTopic(al)} title={al.title} body={al.body} when={alertWhen(al, timeZone)} impact={al.impact} href={al.href} /></li>)}
        </ul>
      ) : null}
      {ride ? <Button variant="secondary" size="sm" href={`/ride/${o.train}`}>Ride the {o.train}</Button> : null}
    </div>
  );
}
