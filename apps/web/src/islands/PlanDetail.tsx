import { AlertCard, Button, Icon, StopsDisclosure } from "@caltrip/ui";
import type { LiveAlert } from "@caltrip/data/live/browser";
import { compare, type Contender } from "../lib/compare";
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
export default function PlanDetail({ o, i, contenders, pair, name, alerts, timeZone, ride }: PlanDetailProps) {
  const note = compare(contenders, i);
  return (
    <div className={`${s.detail} ct-fade`}>
      {note ? <p className={s.compare}>{note}</p> : null}
      <p className={s.runs}>From {name(o.origin)} · to {name(o.terminus)}</p>
      <StopsDisclosure
        listOnly
        stops={o.stops.map((x) => ({ name: name(x.id), time: x.time, isYours: x.id === pair.to }))}
        skipped={o.service !== "local" && o.skipped > 0 ? o.skipped : undefined}
      />
      {alerts.length ? (
        <ul className={s.alerts}>
          {alerts.map((al) => <li key={al.id}><AlertCard className={s.alert} severity={al.severity} title={al.title} body={al.body} when={alertWhen(al, timeZone)} impact={al.impact} href={al.href} /></li>)}
        </ul>
      ) : null}
      <p className={s.tap}><Icon name="check" size={16} /> Tap on with Clipper at {name(pair.from)} before you board, and tap off at {name(pair.to)}.</p>
      {ride ? <Button variant="secondary" size="sm" href={`/ride/${o.train}`}>Ride the {o.train}</Button> : null}
    </div>
  );
}
