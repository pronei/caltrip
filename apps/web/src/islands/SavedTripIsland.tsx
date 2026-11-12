import { useEffect, useState, type ReactNode } from "react";
import { Button, EmptyState, SavedTrip, type SavedTripProps } from "@caltrip/ui";
import s from "./SavedTripIsland.module.css";

const KEY = "caltrip.savedTrip";
type Pair = { from: string; to: string };
type Props = {
  /** The hero's props, with `now` as an ISO string (island props are JSON). */
  trip: Omit<SavedTripProps, "now" | "onReverse" | "onStart" | "onRemind" | "reminded"> & { now: string };
  saved: Pair;
  stations: { id: string; name: string }[];
  /** Static HTML from the page, shown under the hero only while there is a trip. */
  tip?: ReactNode;
};

/** The Now hero: the rider's one saved trip, kept in localStorage. Server HTML shows the fixture trip. */
export default function SavedTripIsland({ trip, saved, stations, tip }: Props) {
  const [pair, setPair] = useState<Pair | null>(saved);
  const [reminded, setReminded] = useState(false);
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;

  useEffect(() => {
    if (new URLSearchParams(location.search).get("trip") === "none") localStorage.removeItem(KEY);
    else if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(saved)); // the prototype rider
    try { setPair(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { setPair(null); }
    setReminded(localStorage.getItem(`caltrip.remind.${trip.train}`) === "1");
  }, []);

  const hasData = pair && pair.from === saved.from && pair.to === saved.to;
  if (pair && hasData) {
    return (
      <>
        <SavedTrip
          {...trip}
          now={new Date(trip.now)}
          reminded={reminded}
          onRemind={() => { const next = !reminded; setReminded(next); localStorage.setItem(`caltrip.remind.${trip.train}`, next ? "1" : "0"); }}
        />
        {tip}
      </>
    );
  }

  const save = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = { from: String(f.get("from")), to: String(f.get("to")) };
    localStorage.setItem(KEY, JSON.stringify(next));
    setPair(next);
  };
  return (
    <EmptyState
      headingLevel={1}
      title={pair ? `No trains in the prototype for ${name(pair.from)} → ${name(pair.to)}` : "Save the trip you ride most"}
      body={pair ? "The prototype only carries the weekday evening San Francisco → Palo Alto schedule. Pick that pair to see it." : "Pick two stations. Caltrip keeps them on this device, no account."}
      action={<form className={s.picker} action="/plan" method="get" onSubmit={save}>
        <label className={s.field}><span className="ct-text-label">From</span>
          <select name="from" defaultValue={saved.from} className={s.select}>{stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <label className={s.field}><span className="ct-text-label">To</span>
          <select name="to" defaultValue={saved.to} className={s.select}>{stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <Button type="submit" variant="primary">Save this trip</Button>
      </form>}
    />
  );
}
