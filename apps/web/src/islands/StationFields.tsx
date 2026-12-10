import { useState } from "react";
import { Icon, StationPicker } from "@caltrip/ui";
import type { BarStation } from "../components/StationBar";
import type { Pair } from "../lib/no-direct";
import s from "./StationFields.module.css";

const OFFLINE = "Finding stations near you needs a connection. Type a station instead.";
const placeHref = (q: string) => `/stations?q=${encodeURIComponent(q)}`;

type Props = {
  stations: BarStation[];
  pair: Pair;
  onChange: (pair: Pair) => void;
  /**
   * Before hydration (the server's HTML) both kinds of field are drawn: the kit's closed fields for readers with
   * script, and the native selects for readers without it (each hidden from the other by `ct-js-only` and
   * `ct-nojs-only` from the first paint). Hydration then keeps the boxes the page painted, so nothing moves (#226).
   * After it, the closed fields alone, and hidden inputs that carry the pair when a GET form submits.
   */
  hydrated: boolean;
  /** The rider's saved trip, for the pickers' shortcut (Plan and Timetable). */
  saved?: Pair;
};

/**
 * From, a swap button and To: the one set of station fields on Plan's and Timetable's bar (`components/StationBar.tsx`)
 * and in Now's forms (the saved-trip form and the Plan a trip card). Choosing the other end's station swaps the two,
 * so origin and destination never match.
 */
export function StationFields({ stations, pair, onChange: emit, hydrated, saved }: Props) {
  const [said, setSaid] = useState("");
  const at = (id: string) => stations.findIndex((x) => x.id === id);
  const name = (id: string) => stations[at(id)]?.name ?? id;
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
    stations.forEach((x, i) => { if (from.reach & (1 << i) && x.reach & (1 << ib) && (!via || (x.express && !via.express))) via = x; });
    return via?.name ?? null;
  };
  // Near you loads on the tap that asks for it, not with the page.
  const findNear = () => import("../lib/near-you").then((m) => m.nearYou(stations), () => Promise.reject(OFFLINE));
  const common = { stations, saved, findNear, changeAt, placeHref };
  const field = (end: "from" | "to", native: boolean, only: string) => end === "from"
    ? <StationPicker {...common} native={native} label="From" name="from" value={pair.from} other={{ id: pair.to, label: "To" }} onChange={(id) => change({ ...pair, from: id })} className={`${s.from} ${only}`} />
    : <StationPicker {...common} native={native} label="To" name="to" value={pair.to} other={{ id: pair.from, label: "From" }} onChange={(id) => change({ ...pair, to: id })} align="end" className={`${s.to} ${only}`} />;
  return (
    <div className={s.od}>
      {field("from", false, "ct-js-only")}
      <button type="button" data-swap className={`${s.swap} ct-js-only`} aria-label="Swap origin and destination" onClick={() => change({ from: pair.to, to: pair.from })}>
        <Icon name="arrow-swap" size={20} />
      </button>
      {field("to", false, "ct-js-only")}
      {hydrated
        ? <><input type="hidden" name="from" value={pair.from} /><input type="hidden" name="to" value={pair.to} /></>
        : <>{field("from", true, "ct-nojs-only")}{field("to", true, "ct-nojs-only")}</>}
      <p className="ct-sr" role="status">{said}</p>
    </div>
  );
}
