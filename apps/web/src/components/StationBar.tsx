import { useId, type ReactNode } from "react";
import { Button, Icon } from "@caltrip/ui";
import s from "./StationBar.module.css";

export type Pair = { from: string; to: string };
type Props = {
  stations: { id: string; name: string }[];
  pair: Pair;
  onChange: (pair: Pair) => void;
  /** The page the form GETs before hydration ("/plan", "/timetable"). */
  action: string;
  /** After hydration changes apply at once. The form's submit button is for readers without script (`ct-nojs-only`). */
  hydrated: boolean;
  /** A line under the selects ("Leaving now · 5:57 PM"). */
  children?: ReactNode;
};

/** Origin and destination selects with a swap button: one bar for Plan and Timetable. A GET form without script. */
export function StationBar({ stations, pair, onChange: emit, action, hydrated, children }: Props) {
  const id = useId();
  const options = stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  // Picking the other end's station swaps the two, so origin and destination never match.
  const onChange = (next: Pair) => emit(next.from === next.to ? { from: pair.to, to: pair.from } : next);
  return (
    <form className={`card ${s.od}`} action={action} method="get" onSubmit={(e) => e.preventDefault()}>
      <div className={`${s.field} ${s.from}`}><label htmlFor={`${id}f`} className="ct-text-label">From</label>
        <select id={`${id}f`} name="from" className={s.select} value={pair.from} onChange={(e) => onChange({ ...pair, from: e.target.value })}>{options}</select>
      </div>
      <button type="button" className={`${s.swap} ct-js-only`} aria-label="Swap origin and destination" onClick={() => onChange({ from: pair.to, to: pair.from })}>
        <Icon name="arrow-swap" size={20} />
      </button>
      <div className={`${s.field} ${s.to}`}><label htmlFor={`${id}t`} className="ct-text-label">To</label>
        <select id={`${id}t`} name="to" className={s.select} value={pair.to} onChange={(e) => onChange({ ...pair, to: e.target.value })}>{options}</select>
      </div>
      {children ? <div className={s.extra}>{children}</div> : null}
      {!hydrated ? <Button type="submit" variant="secondary" size="sm" className={`${s.submit} ct-nojs-only`}>Show trains</Button> : null}
    </form>
  );
}

const SOUTH_COUNTY = ["capitol", "blossom-hill", "morgan-hill", "san-martin", "gilroy"];
/** Why a pair has no train: only South County stations need a change, at San Jose Diridon. */
export const noDirect = (p: Pair) =>
  `No direct train between them in the published timetable.${SOUTH_COUNTY.includes(p.from) !== SOUTH_COUNTY.includes(p.to) ? " South County trains connect with the rest of the line at San Jose Diridon." : ""}`;
