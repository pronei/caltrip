import { useEffect, useState, type ReactNode } from "react";
import { Button, Icon, StationPicker, type StationPickerStation } from "@caltrip/ui";
import type { Pair } from "../lib/no-direct";
import s from "./StationBar.module.css";

export type { Pair };
/**
 * A station as the bar's pickers need it (lib/schedule.ts `PICKER_STATIONS`, from the published GTFS): where it is, for
 * Near you, and `reach`, a bit for each station in line order that a train runs to from here without a change.
 */
export type BarStation = StationPickerStation & { lat: number; lon: number; reach: number };
type Props = {
  stations: BarStation[];
  pair: Pair;
  onChange: (pair: Pair) => void;
  /** The page the form GETs before hydration ("/plan", "/timetable"). */
  action: string;
  /** After hydration changes apply at once. The form's submit button is for readers without script (`ct-nojs-only`). */
  hydrated: boolean;
  /** A line under the pickers ("Leaving now · 5:57 PM"). */
  children?: ReactNode;
};

const SAVED = "caltrip.savedTrip";
const OFFLINE = "Finding stations near you needs a connection. Type a station instead.";
const placeHref = (q: string) => `/stations?q=${encodeURIComponent(q)}`;

/** Origin and destination as two StationPickers with a swap button: one bar for Plan and Timetable. A GET form without script. */
export function StationBar({ stations, pair, onChange: emit, action, hydrated, children }: Props) {
  const [saved, setSaved] = useState<Pair>();
  const [said, setSaid] = useState("");
  const at = (id: string) => stations.findIndex((x) => x.id === id);
  const name = (id: string) => stations[at(id)]?.name ?? id;

  // The rider's saved trip, for the pickers' shortcut: read once the island runs (it lives on this device only).
  useEffect(() => {
    if (!hydrated) return;
    try {
      const v = JSON.parse(localStorage.getItem(SAVED) ?? "null");
      if (v && at(v.from) >= 0 && at(v.to) >= 0 && v.from !== v.to) setSaved({ from: v.from, to: v.to });
    } catch { /* none saved */ }
  }, [hydrated]);

  // Picking the other end's station swaps the two, so origin and destination never match.
  const change = (next: Pair) => {
    const p = next.from === next.to ? { from: pair.to, to: pair.from } : next;
    setSaid([p.from !== pair.from && `From is ${name(p.from)}.`, p.to !== pair.to && `To is ${name(p.to)}.`].filter(Boolean).join(" "));
    emit(p);
  };

  // Where a trip changes trains: none when a train runs through, else a station both ends reach directly, an Express
  // stop first (San Jose Diridon for South County). `reach` holds one bit per station, so the line fits in 31.
  const changeAt = (a: string, b: string): string | null => {
    const from = stations[at(a)], ib = at(b);
    if (!from || ib < 0 || from.reach & (1 << ib)) return null;
    let via: BarStation | undefined;
    stations.forEach((x, i) => {
      if (from.reach & (1 << i) && x.reach & (1 << ib) && (!via || (x.express && !via.express))) via = x;
    });
    return via?.name ?? null;
  };

  // Near you loads on the tap that asks for it, not with the page.
  const findNear = () => import("../lib/near-you").then((m) => m.nearYou(stations), () => Promise.reject(OFFLINE));

  const common = { stations, native: !hydrated, saved, findNear, changeAt, placeHref };
  return (
    <form className={`card ${s.od}`} action={action} method="get" onSubmit={(e) => e.preventDefault()}>
      <StationPicker {...common} label="From" name="from" value={pair.from} other={{ id: pair.to, label: "To" }} onChange={(id) => change({ ...pair, from: id })} className={s.from} />
      <button type="button" className={`${s.swap} ct-js-only`} aria-label="Swap origin and destination" onClick={() => change({ from: pair.to, to: pair.from })}>
        <Icon name="arrow-swap" size={20} />
      </button>
      <StationPicker {...common} label="To" name="to" value={pair.to} other={{ id: pair.from, label: "From" }} onChange={(id) => change({ ...pair, to: id })} align="end" className={s.to} />
      {children ? <div className={s.extra}>{children}</div> : null}
      {!hydrated ? <Button type="submit" variant="secondary" size="sm" className={`${s.submit} ct-nojs-only`}>Show trains</Button> : null}
      <p className="ct-sr" role="status">{said}</p>
    </form>
  );
}
