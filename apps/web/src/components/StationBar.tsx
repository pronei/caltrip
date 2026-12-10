import { useEffect, useState, type ReactNode } from "react";
import { Button, type StationPickerStation } from "@caltrip/ui";
import type { Pair } from "../lib/no-direct";
import { StationFields } from "../islands/StationFields";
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

/** Origin and destination (`islands/StationFields.tsx`) in a card: one bar for Plan and Timetable. A GET form without script. */
export function StationBar({ stations, pair, onChange, action, hydrated, children }: Props) {
  const [saved, setSaved] = useState<Pair>();

  // The rider's saved trip, for the pickers' shortcut: read once the island runs (it lives on this device only).
  useEffect(() => {
    if (!hydrated) return;
    const known = (id: string) => stations.some((x) => x.id === id);
    try {
      const v = JSON.parse(localStorage.getItem(SAVED) ?? "null");
      if (v && known(v.from) && known(v.to) && v.from !== v.to) setSaved({ from: v.from, to: v.to });
    } catch { /* none saved */ }
  }, [hydrated]);

  return (
    <form className={`card ${s.bar}`} action={action} method="get" onSubmit={(e) => e.preventDefault()}>
      <StationFields stations={stations} pair={pair} onChange={onChange} hydrated={hydrated} saved={saved} />
      {children ? <div className={s.extra}>{children}</div> : null}
      {!hydrated ? <Button type="submit" variant="secondary" size="sm" className={`${s.submit} ct-nojs-only`}>Show trains</Button> : null}
    </form>
  );
}
