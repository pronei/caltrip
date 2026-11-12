import type { ReactNode } from "react";
import { Button, Icon } from "@caltrip/ui";
import s from "./StationBar.module.css";

export type Pair = { from: string; to: string };
type Props = {
  stations: { id: string; name: string }[];
  pair: Pair;
  onChange: (pair: Pair) => void;
  /** The page the form GETs before hydration ("/plan", "/timetable"). */
  action: string;
  /** Before hydration the form shows a submit button; after, changes apply at once. */
  hydrated: boolean;
  /** A line under the selects ("Leaving now · 5:57 PM"). */
  children?: ReactNode;
};

/** Origin and destination selects with a swap button: one bar for Plan and Timetable. A GET form without script. */
export function StationBar({ stations, pair, onChange, action, hydrated, children }: Props) {
  const options = stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  return (
    <form className={`card ${s.od}`} action={action} method="get" onSubmit={(e) => e.preventDefault()}>
      <label className={s.field}><span className="ct-text-label">From</span>
        <select name="from" className={s.select} value={pair.from} onChange={(e) => onChange({ ...pair, from: e.target.value })}>{options}</select>
      </label>
      <button type="button" className={`${s.swap} ct-js-only`} aria-label="Swap origin and destination" onClick={() => onChange({ from: pair.to, to: pair.from })}>
        <Icon name="arrow-swap" size={20} />
      </button>
      <label className={s.field}><span className="ct-text-label">To</span>
        <select name="to" className={s.select} value={pair.to} onChange={(e) => onChange({ ...pair, to: e.target.value })}>{options}</select>
      </label>
      {children ? <div className={s.extra}>{children}</div> : null}
      {!hydrated ? <Button type="submit" variant="secondary" size="sm" className={s.submit}>Show trains</Button> : null}
    </form>
  );
}
